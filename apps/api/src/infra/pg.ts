// Client PostgreSQL minimal, écrit avec la seule bibliothèque standard de Node (protocole v3).
// Pourquoi : l'environnement de développement n'a pas accès à npm. Le paquet `pg` (ou Prisma) pourra
// le remplacer sans toucher au reste : seule l'interface `Db` ci-dessous est utilisée ailleurs.
// Gère : socket Unix ou TCP, authentification trust / mot de passe / MD5 / SCRAM-SHA-256,
// requêtes paramétrées (jamais de concaténation de valeurs dans le SQL), transactions, petite réserve de connexions.
import net from 'node:net';
import crypto from 'node:crypto';

export type Param = string | number | boolean | Date | Buffer | null;
export type Row = Record<string, unknown>;
export interface Db {
  query<T extends Row = Row>(sql: string, params?: Param[]): Promise<T[]>;
  tx<R>(fn: (db: Db) => Promise<R>): Promise<R>;
}

export class PgError extends Error {
  constructor(public readonly fields: Record<string, string>) { super(fields.M ?? 'erreur PostgreSQL'); }
  get sqlState() { return this.fields.C ?? ''; }
  get constraint() { return this.fields.n ?? ''; }
}

export interface PgConfig { host: string; port: number; user: string; database: string; password?: string; max?: number }

/** postgres://user:pass@host:port/db ou postgres://user@/db?host=/chemin/socket */
export function parseUrl(url: string): PgConfig {
  const u = new URL(url.replace('@/', '@localhost/')); // « user@/base?host=/socket » : hôte vide accepté
  const host = u.searchParams.get('host') ?? (u.hostname || 'localhost');
  const cfg: PgConfig = { host, port: Number(u.searchParams.get('port') ?? (u.port || 5432)), user: decodeURIComponent(u.username), database: u.pathname.slice(1) || 'postgres' };
  if (u.password) cfg.password = decodeURIComponent(u.password);
  return cfg;
}

// Types renvoyés en texte, convertis selon leur OID.
function decode(oid: number, v: string): unknown {
  switch (oid) {
    case 16: return v === 't';
    case 20: case 21: case 23: { const n = Number(v); return Number.isSafeInteger(n) ? n : v; }
    case 700: case 701: case 1700: return Number(v);
    case 17: return Buffer.from(v.slice(2), 'hex');
    case 1114: case 1184: return new Date(v.includes('T') ? v : v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
    case 114: case 3802: return JSON.parse(v);
    default: return v; // date (1082) reste 'AAAA-MM-JJ' : pas de décalage de fuseau
  }
}
function encode(p: Param): string | null {
  if (p === null) return null;
  if (Buffer.isBuffer(p)) return '\\x' + p.toString('hex');
  if (p instanceof Date) return p.toISOString();
  if (typeof p === 'boolean') return p ? 't' : 'f';
  return String(p);
}

class Conn {
  private sock!: net.Socket;
  private buf = Buffer.alloc(0);
  private waiters: ((m: { type: string; body: Buffer }) => void)[] = [];
  private inbox: { type: string; body: Buffer }[] = [];
  private closedErr: Error | null = null;
  constructor(private cfg: PgConfig) {}

  async open() {
    const opts = this.cfg.host.startsWith('/') ? { path: `${this.cfg.host}/.s.PGSQL.${this.cfg.port}` } : { host: this.cfg.host, port: this.cfg.port };
    this.sock = net.connect(opts);
    await new Promise<void>((ok, ko) => { this.sock.once('connect', ok); this.sock.once('error', ko); });
    this.sock.on('data', (d: Buffer) => this.onData(d));
    this.sock.on('error', e => this.fail(e));
    this.sock.on('close', () => this.fail(new Error('connexion PostgreSQL fermée')));
    const params = Buffer.from(`user\0${this.cfg.user}\0database\0${this.cfg.database}\0client_encoding\0UTF8\0TimeZone\0UTC\0DateStyle\0ISO\0\0`);
    const head = Buffer.alloc(8); head.writeInt32BE(8 + params.length); head.writeInt32BE(196608, 4);
    this.sock.write(Buffer.concat([head, params]));
    await this.auth();
  }

  private fail(e: Error) { this.closedErr ??= e; for (const w of this.waiters.splice(0)) w({ type: '!', body: Buffer.alloc(0) }); }
  private onData(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1);
      if (this.buf.length < 1 + len) break;
      const msg = { type: String.fromCharCode(this.buf[0]!), body: this.buf.subarray(5, 1 + len) };
      this.buf = this.buf.subarray(1 + len);
      const w = this.waiters.shift(); if (w) w(msg); else this.inbox.push(msg);
    }
  }
  private next(): Promise<{ type: string; body: Buffer }> {
    const m = this.inbox.shift(); if (m) return Promise.resolve(m);
    if (this.closedErr) return Promise.reject(this.closedErr);
    return new Promise((ok, ko) => this.waiters.push(x => x.type === '!' ? ko(this.closedErr) : ok(x)));
  }
  private send(type: string, body: Buffer) {
    const h = Buffer.alloc(5); h.write(type); h.writeInt32BE(4 + body.length, 1);
    this.sock.write(Buffer.concat([h, body]));
  }
  private static fields(body: Buffer) {
    const f: Record<string, string> = {}; let i = 0;
    while (i < body.length && body[i] !== 0) { const k = String.fromCharCode(body[i]!); const end = body.indexOf(0, i + 1); f[k] = body.toString('utf8', i + 1, end); i = end + 1; }
    return f;
  }

  private async auth() {
    let scram: { nonce: string; first: string; serverSig?: Buffer } | null = null;
    for (;;) {
      const m = await this.next();
      if (m.type === 'E') throw new PgError(Conn.fields(m.body));
      if (m.type === 'Z') return;
      if (m.type !== 'R') continue; // S (paramètres), K (clé), N (avis) : ignorés
      const kind = m.body.readInt32BE(0);
      const pw = this.cfg.password ?? '';
      if (kind === 0) continue;
      if (kind === 3) this.send('p', Buffer.from(pw + '\0'));
      else if (kind === 5) {
        const inner = crypto.createHash('md5').update(pw + this.cfg.user).digest('hex');
        const outer = crypto.createHash('md5').update(Buffer.concat([Buffer.from(inner), m.body.subarray(4, 8)])).digest('hex');
        this.send('p', Buffer.from('md5' + outer + '\0'));
      } else if (kind === 10) {
        const nonce = crypto.randomBytes(18).toString('base64');
        const first = `n=*,r=${nonce}`;
        const mech = Buffer.from('SCRAM-SHA-256\0'); const len = Buffer.alloc(4); len.writeInt32BE(Buffer.byteLength('n,,' + first));
        this.send('p', Buffer.concat([mech, len, Buffer.from('n,,' + first)]));
        scram = { nonce, first };
      } else if (kind === 11 && scram) {
        const sf = m.body.subarray(4).toString();
        const a = Object.fromEntries(sf.split(',').map(p => [p[0], p.slice(2)]));
        if (!a.r?.startsWith(scram.nonce)) throw new Error('SCRAM : nonce invalide');
        const salted = crypto.pbkdf2Sync(pw.normalize('NFKC'), Buffer.from(a.s!, 'base64'), Number(a.i), 32, 'sha256');
        const hmac = (k: Buffer, s: string) => crypto.createHmac('sha256', k).update(s).digest();
        const clientKey = hmac(salted, 'Client Key');
        const storedKey = crypto.createHash('sha256').update(clientKey).digest();
        const without = `c=biws,r=${a.r}`;
        const authMsg = `${scram.first},${sf},${without}`;
        const sig = hmac(storedKey, authMsg);
        const proof = Buffer.from(clientKey.map((b, i) => b ^ sig[i]!));
        scram.serverSig = hmac(hmac(salted, 'Server Key'), authMsg);
        this.send('p', Buffer.from(`${without},p=${proof.toString('base64')}`));
      } else if (kind === 12 && scram) {
        const v = m.body.subarray(4).toString().match(/v=([^,]+)/)?.[1];
        if (!v || !scram.serverSig || !crypto.timingSafeEqual(Buffer.from(v, 'base64'), scram.serverSig)) throw new Error('SCRAM : signature du serveur invalide');
      } else throw new Error(`authentification PostgreSQL non gérée (${kind})`);
    }
  }

  async query(sql: string, params: Param[]): Promise<Row[]> {
    const cstr = (s: string) => Buffer.from(s + '\0');
    const i16 = (n: number) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
    const i32 = (n: number) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
    this.send('P', Buffer.concat([cstr(''), cstr(sql), i16(0)]));
    const vals = params.map(encode).map(v => v === null ? i32(-1) : Buffer.concat([i32(Buffer.byteLength(v)), Buffer.from(v)]));
    this.send('B', Buffer.concat([cstr(''), cstr(''), i16(0), i16(params.length), ...vals, i16(0)]));
    this.send('D', Buffer.concat([Buffer.from('P'), cstr('')]));
    this.send('E', Buffer.concat([cstr(''), i32(0)]));
    this.send('S', Buffer.alloc(0));
    let cols: { name: string; oid: number }[] = []; const rows: Row[] = []; let err: PgError | null = null;
    for (;;) {
      const m = await this.next();
      if (m.type === 'T') {
        const n = m.body.readInt16BE(0); let o = 2; cols = [];
        for (let k = 0; k < n; k++) { const end = m.body.indexOf(0, o); const name = m.body.toString('utf8', o, end); o = end + 1; const oid = m.body.readInt32BE(o + 6); o += 18; cols.push({ name, oid }); }
      } else if (m.type === 'D') {
        const n = m.body.readInt16BE(0); let o = 2; const r: Row = {};
        for (let k = 0; k < n; k++) { const len = m.body.readInt32BE(o); o += 4; const c = cols[k]!; if (len < 0) r[c.name] = null; else { r[c.name] = decode(c.oid, m.body.toString('utf8', o, o + len)); o += len; } }
        rows.push(r);
      } else if (m.type === 'E') err = new PgError(Conn.fields(m.body));
      else if (m.type === 'Z') { if (err) throw err; return rows; }
    }
  }
  close() { try { this.send('X', Buffer.alloc(0)); this.sock.end(); } catch { /* déjà fermée */ } }
  get broken() { return this.closedErr !== null; }
}

export class Pool implements Db {
  private idle: Conn[] = []; private count = 0; private queue: ((c: Conn) => void)[] = [];
  constructor(private cfg: PgConfig) {}
  private async acquire(): Promise<Conn> {
    const c = this.idle.pop(); if (c) return c;
    if (this.count < (this.cfg.max ?? 10)) { this.count++; const n = new Conn(this.cfg); try { await n.open(); return n; } catch (e) { this.count--; throw e; } }
    return new Promise(ok => this.queue.push(ok));
  }
  private release(c: Conn) {
    if (c.broken) { this.count--; return; }
    const w = this.queue.shift(); if (w) w(c); else this.idle.push(c);
  }
  async query<T extends Row = Row>(sql: string, params: Param[] = []): Promise<T[]> {
    const c = await this.acquire();
    try { return await c.query(sql, params) as T[]; } finally { this.release(c); }
  }
  /** Transaction sur une seule connexion ; annulée si `fn` échoue. */
  async tx<R>(fn: (db: Db) => Promise<R>): Promise<R> {
    const c = await this.acquire();
    const scoped: Db = { query: async <T extends Row>(sql: string, p: Param[] = []) => await c.query(sql, p) as T[], tx: f => f(scoped) };
    try {
      await c.query('BEGIN', []);
      const r = await fn(scoped);
      await c.query('COMMIT', []);
      return r;
    } catch (e) { await c.query('ROLLBACK', []).catch(() => undefined); throw e; } finally { this.release(c); }
  }
  async end() { for (const c of this.idle.splice(0)) c.close(); this.count = 0; }
}
