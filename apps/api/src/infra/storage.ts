// Stockage objet privé (B-16, T-003). Aucun objet n'est public : tout accès passe par une URL signée de
// quelques minutes, délivrée par l'API après vérification des droits (politique d'accès).
//  - S3Store : Cloudflare R2 (API S3), signature AWS SigV4 en paramètres d'URL, sans SDK.
//  - LocalStore : développement et tests, fichiers sur disque, URL signées HMAC servies par l'API sous /api/store/.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type http from 'node:http';

export interface ObjectStore {
  /** URL d'envoi direct depuis le téléphone (PUT), valable `ttl` secondes. */
  presignPut(key: string, contentType: string, ttl: number): Promise<{ url: string; headers: Record<string, string> }>;
  /** URL de lecture, valable `ttl` secondes. */
  presignGet(key: string, ttl: number, downloadName?: string): Promise<string>;
  head(key: string): Promise<{ size: number } | null>;
  read(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

export const MAX_OBJECT_BYTES = 15 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------
// Signature AWS SigV4 (requête pré-signée). Testée sur l'exemple officiel d'AWS (test/storage.test.ts).
// ---------------------------------------------------------------------------------------------
const hmac = (k: Buffer | string, s: string) => crypto.createHmac('sha256', k).update(s, 'utf8').digest();
const hex = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
/** Encodage RFC 3986 exigé par SigV4. */
export const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const amzDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function presignV4(o: {
  method: string; url: string; region: string; accessKeyId: string; secretAccessKey: string;
  date: Date; expires: number; extraQuery?: Record<string, string>; service?: string;
}): string {
  const u = new URL(o.url);
  const date = amzDate(o.date), day = date.slice(0, 8), service = o.service ?? 's3';
  const scope = `${day}/${o.region}/${service}/aws4_request`;
  const q: Record<string, string> = {
    ...(o.extraQuery ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${o.accessKeyId}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': String(o.expires),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQuery = Object.keys(q).sort().map(k => `${rfc3986(k)}=${rfc3986(q[k]!)}`).join('&');
  const canonicalPath = u.pathname.split('/').map(seg => rfc3986(decodeURIComponent(seg))).join('/');
  const canonical = [o.method, canonicalPath, canonicalQuery, `host:${u.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', date, scope, hex(canonical)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${o.secretAccessKey}`, day), o.region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(toSign, 'utf8').digest('hex');
  return `${u.origin}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export class S3Store implements ObjectStore {
  constructor(private c: { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string; region?: string; now?: () => Date; http?: typeof fetch }) {}
  private url(key: string) { return `${this.c.endpoint.replace(/\/$/, '')}/${this.c.bucket}/${key}`; }
  private sign(method: string, key: string, ttl: number, extraQuery?: Record<string, string>) {
    return presignV4({ method, url: this.url(key), region: this.c.region ?? 'auto', accessKeyId: this.c.accessKeyId, secretAccessKey: this.c.secretAccessKey, date: (this.c.now ?? (() => new Date()))(), expires: ttl, ...(extraQuery ? { extraQuery } : {}) });
  }
  private get f() { return this.c.http ?? fetch; }
  async presignPut(key: string, contentType: string, ttl: number) { return { url: this.sign('PUT', key, ttl), headers: { 'content-type': contentType } }; }
  async presignGet(key: string, ttl: number, downloadName?: string) {
    return this.sign('GET', key, ttl, downloadName ? { 'response-content-disposition': `attachment; filename="${downloadName.replace(/[^\w.-]/g, '_')}"` } : undefined);
  }
  async head(key: string) {
    const r = await this.f(this.sign('HEAD', key, 60), { method: 'HEAD' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`stockage : HEAD ${r.status}`);
    return { size: Number(r.headers.get('content-length') ?? -1) };
  }
  async read(key: string) {
    const r = await this.f(this.sign('GET', key, 60));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`stockage : GET ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  async delete(key: string) {
    const r = await this.f(this.sign('DELETE', key, 60), { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error(`stockage : DELETE ${r.status}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Stockage local (développement, tests). Refusé en production (compose.ts).
// ---------------------------------------------------------------------------------------------
const KEY_RE = /^[a-z]\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
export const LOCAL_STORE_PREFIX = '/api/store/';

export class LocalStore implements ObjectStore {
  constructor(private c: { dir: string; secret: string; now?: () => Date }) {}
  private now() { return (this.c.now ?? (() => new Date()))(); }
  private file(key: string) { if (!KEY_RE.test(key)) throw new Error('clé de stockage invalide'); return path.join(this.c.dir, key.replaceAll('/', '_')); }
  private sig(method: string, key: string, exp: number, extra: string) { return crypto.createHmac('sha256', this.c.secret).update(`${method}\n${key}\n${exp}\n${extra}`).digest('base64url'); }
  private signed(method: string, key: string, ttl: number, extra = '') {
    const exp = Math.floor(this.now().getTime() / 1000) + ttl;
    const q = new URLSearchParams({ m: method, e: String(exp), s: this.sig(method, key, exp, extra) });
    if (extra) q.set('x', extra);
    return `${LOCAL_STORE_PREFIX}${key}?${q}`;
  }
  async presignPut(key: string, contentType: string, ttl: number) { return { url: this.signed('PUT', key, ttl, contentType), headers: { 'content-type': contentType } }; }
  async presignGet(key: string, ttl: number) { return this.signed('GET', key, ttl); }
  async head(key: string) { try { return { size: (await fs.stat(this.file(key))).size }; } catch { return null; } }
  async read(key: string) { try { return await fs.readFile(this.file(key)); } catch { return null; } }
  async delete(key: string) { await fs.rm(this.file(key), { force: true }); await fs.rm(`${this.file(key)}.type`, { force: true }); }

  /** Sert les URL signées (comme R2). Renvoie false si la requête ne concerne pas le stockage local. */
  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
    const u = new URL(req.url ?? '/', 'http://x');
    if (!u.pathname.startsWith(LOCAL_STORE_PREFIX)) return false;
    res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff');
    const key = u.pathname.slice(LOCAL_STORE_PREFIX.length);
    const m = u.searchParams.get('m') ?? '', e = Number(u.searchParams.get('e')), s = u.searchParams.get('s') ?? '', x = u.searchParams.get('x') ?? '';
    const deny = (code: number) => { res.statusCode = code; res.end(); return true; };
    if (!KEY_RE.test(key) || m !== req.method || !Number.isFinite(e)) return deny(403);
    if (e < Math.floor(this.now().getTime() / 1000)) return deny(403);
    const want = Buffer.from(this.sig(m, key, e, x)), got = Buffer.from(s);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return deny(403);
    if (m === 'PUT') {
      if (String(req.headers['content-type'] ?? '') !== x) return deny(403); // comme R2 : le type signé doit correspondre
      const chunks: Buffer[] = []; let n = 0;
      for await (const c of req) { n += (c as Buffer).length; if (n > MAX_OBJECT_BYTES) return deny(413); chunks.push(c as Buffer); }
      await fs.mkdir(this.c.dir, { recursive: true });
      await fs.writeFile(this.file(key), Buffer.concat(chunks));
      await fs.writeFile(`${this.file(key)}.type`, x);
      res.statusCode = 200; res.end(); return true;
    }
    if (m === 'GET') {
      const data = await this.read(key);
      if (!data) return deny(404);
      res.setHeader('content-type', (await fs.readFile(`${this.file(key)}.type`, 'utf8').catch(() => 'application/octet-stream')));
      res.setHeader('content-security-policy', "default-src 'none'; sandbox");
      res.statusCode = 200; res.end(data); return true;
    }
    return deny(405);
  }
}
