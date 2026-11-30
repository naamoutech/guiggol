// Bout en bout sur une vraie base PostgreSQL et un vrai serveur HTTP.
// Lancé par db/run-api-tests.sh (base jetable) ; ignoré si PG_TEST_URL est absent.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from '../src/infra/pg.ts';
import { compose } from '../src/compose.ts';
import { createNestApp } from '../src/nest/main.ts';
import { CapturingSender, TestClock } from '../src/app/memory.ts';
import { createHandler } from '../src/http/server.ts';

const URL_ = process.env.PG_TEST_URL;
const skip = !URL_ && 'PG_TEST_URL absent (lancer db/run-api-tests.sh)';
const ORIGIN = 'https://app.guiggol.com', SECRET = 's'.repeat(40);
let db: Pool, server: http.Server, base: string;
const sender = new CapturingSender();
const clock = new TestClock(new Date());

const IMPL = process.env.API_IMPL === 'http' ? 'http' : 'nest';
let closeServer: () => Promise<void>;
before(async () => {
  if (skip) return;
  const env = { NODE_ENV: 'production', DATABASE_URL: URL_!, APP_ORIGIN: ORIGIN, CODE_SECRET: SECRET, IDV_FINGERPRINT_SECRET: SECRET };
  const app = await compose(env, { sender, clock });
  db = app.db;
  if (IMPL === 'nest') {
    const nest = await createNestApp(app);
    await nest.listen(0, '127.0.0.1');
    base = (await nest.getUrl()).replace('[::1]', '127.0.0.1');
    closeServer = () => nest.close();
  } else {
    const h = createHandler(app);
    server = http.createServer((q, s) => void h(q, s));
    await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    closeServer = () => new Promise(ok => server.close(() => ok()));
  }
});
after(async () => { if (skip) return; await closeServer(); await db.end(); });

async function call(method: string, path: string, body?: unknown, cookie?: string, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { origin: ORIGIN, 'x-guiggol-request': '1', ...extra };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? null : JSON.stringify(body) });
  const setCookie = r.headers.get('set-cookie');
  return { status: r.status, json: await r.json() as Record<string, any>, cookie: setCookie?.split(';')[0], headers: r.headers };
}
async function signup(identifier: string, name: string) {
  const s = await call('POST', '/api/auth/signup', { identifier, country: 'GN', displayName: name, birthDate: '1995-03-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const v = await call('POST', '/api/auth/verify', { identifier, country: 'GN', code: sender.last().code });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return v.cookie!;
}
async function certify(userId: string, n: string, name: string) {
  await db.query(`INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
    VALUES ($1,'team','passport','GN',$2,$3,'guiggol_team','t','verified',now())`, [userId, Buffer.alloc(32, n), Buffer.alloc(32, name)]);
}

test('client PostgreSQL : paramètres, types, erreurs de contrainte, transaction annulée', { skip }, async () => {
  const [r] = await db.query("SELECT $1::int AS n, $2::bytea AS b, $3::timestamptz AS t, $4::bool AS ok, $5::text AS s, NULL AS z, '2026-02-28'::date AS d",
    [42, Buffer.from([1, 2, 255]), new Date('2026-11-30T10:00:00.123Z'), true, "l'apostrophe ; DROP TABLE users;--"]);
  assert.deepEqual(r, { n: 42, b: Buffer.from([1, 2, 255]), t: new Date('2026-11-30T10:00:00.123Z'), ok: true, s: "l'apostrophe ; DROP TABLE users;--", z: null, d: '2026-02-28' });
  await assert.rejects(db.query("INSERT INTO users (display_name, birth_date, country) VALUES ('', '1990-01-01', 'GN')"), (e: any) => e.sqlState === '23514');
  await assert.rejects(db.tx(async t => { await t.query("INSERT INTO couples (name) VALUES ('annulé')"); throw new Error('stop'); }));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM couples WHERE name = 'annulé'"))[0]!.n, 0);
});

test('HTTP : CSRF, JSON obligatoire, champs inconnus refusés, en-têtes de sécurité', { skip }, async () => {
  const noHeader = await fetch(base + '/api/auth/login', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noHeader.status, 403);
  const evil = await call('POST', '/api/auth/login', {}, undefined, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
  const extra = await call('POST', '/api/auth/login', { identifier: 'a@b.co', country: 'GN', password: 'x', admin: true });
  assert.deepEqual([extra.status, extra.json.error], [400, 'invalid_admin']);
  const health = await call('GET', '/api/health');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal((await call('GET', '/api/inconnu')).status, 404);
});

test('parcours complet en base : inscription, session, couple, invitation, partenaire, déconnexion', { skip }, async () => {
  const a = await signup('awa.http@example.com', 'Awa');
  assert.match(a, /^__Host-guiggol_session=/);
  const meA = await call('GET', '/api/me', undefined, a);
  assert.equal(meA.json.displayName, 'Awa'); assert.equal(meA.json.couple, null); assert.equal(meA.json.certification.canWrite, true);

  // Compte déjà existant : même réponse, aucun nouveau code envoyé.
  const before = sender.sent.length;
  const again = await call('POST', '/api/auth/signup', { identifier: 'awa.http@example.com', country: 'GN', displayName: 'X', birthDate: '1995-03-01', password: 'autre-mot-de-passe', locale: 'fr', acceptedTerms: true });
  assert.deepEqual([again.status, again.json.status, sender.sent.length], [200, 'code_sent', before]);

  const created = await call('POST', '/api/couple', { since: '2020-06-12' }, a);
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const inv = await call('POST', '/api/couple/invitations', {}, a);
  const token = String(inv.json.link).split('#')[1]!;

  const b = await signup('+224 622 00 00 01', 'Mamadou');
  assert.equal(sender.last().kind, 'whatsapp');
  const joined = await call('POST', '/api/couple/join', { token }, b);
  assert.equal(joined.status, 200, JSON.stringify(joined.json));
  assert.equal(joined.json.coupleId, created.json.coupleId);
  assert.equal((await call('GET', '/api/me', undefined, a)).json.couple.partner.displayName, 'Mamadou');

  // Un troisième ne peut pas entrer, même avec une nouvelle invitation.
  const c = await signup('kadi.http@example.com', 'Kadi');
  const inv2 = await call('POST', '/api/couple/invitations', {}, a);
  assert.deepEqual([inv2.status, inv2.json.error], [409, 'couple_full']);
  assert.equal((await call('POST', '/api/couple/join', { token }, c)).status, 409);

  // Connexion par mot de passe, liste des sessions, déconnexion qui révoque vraiment.
  const login = await call('POST', '/api/auth/login', { identifier: 'awa.http@example.com', country: 'GN', password: 'motdepasse-solide' });
  assert.equal(login.status, 200);
  const sessions = await call('GET', '/api/sessions', undefined, login.cookie);
  assert.equal(sessions.json.length, 2);
  assert.equal((await call('POST', '/api/auth/logout', {}, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/me', undefined, login.cookie)).status, 401);
  assert.equal((await call('GET', '/api/me', undefined, a)).status, 200); // l'autre appareil reste connecté
  const wrong = await call('POST', '/api/auth/login', { identifier: 'awa.http@example.com', country: 'GN', password: 'mauvais' });
  assert.deepEqual([wrong.status, wrong.json.error], [401, 'invalid_credentials']);
});

test('certification : après 10 jours sans certification, impossible de créer un couple ; certifié, c\'est possible', { skip }, async () => {
  const cookie = await signup('bintou.http@example.com', 'Bintou');
  const me = await call('GET', '/api/me', undefined, cookie);
  clock.advance(11 * 24 * 3600_000);
  try {
    const refused = await call('POST', '/api/couple', {}, cookie);
    assert.deepEqual([refused.status, refused.json.error], [403, 'certification_required']);
    await certify(me.json.id, 'B', 'b');
    assert.equal((await call('POST', '/api/couple', {}, cookie)).status, 200);
  } finally { clock.advance(-11 * 24 * 3600_000); }
});

test('mauvais code : compteur en base, blocage après 5 essais', { skip }, async () => {
  await call('POST', '/api/auth/signup', { identifier: 'fanta.http@example.com', country: 'GN', displayName: 'Fanta', birthDate: '1990-01-01', password: 'motdepasse-solide', locale: 'en', acceptedTerms: true });
  const good = sender.last().code, badCode = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/auth/verify', { identifier: 'fanta.http@example.com', country: 'GN', code: badCode })).json.error, 'wrong_code');
  const last = await call('POST', '/api/auth/verify', { identifier: 'fanta.http@example.com', country: 'GN', code: good });
  assert.notEqual(last.status, 200);
});

test('anti-abus en base : trop de codes vers la même adresse', { skip }, async () => {
  const id = 'spam.http@example.com';
  const s = () => call('POST', '/api/auth/signup', { identifier: id, country: 'GN', displayName: 'S', birthDate: '1990-01-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true });
  assert.equal((await s()).status, 200);
  const codes = await db.query("SELECT key, hits FROM rate_limit_counters WHERE key = 'code_dest:spam.http@example.com'");
  assert.equal(codes[0]!.hits, 1);
});

test('Argon2id réel : le mot de passe est stocké haché au format exigé par la base', { skip }, async () => {
  const [r] = await db.query("SELECT p.password_hash FROM password_credentials p JOIN user_channels c ON c.user_id = p.user_id WHERE c.value = 'awa.http@example.com'");
  assert.match(String(r!.password_hash), /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
});

test('B-11 : mot de passe oublié — code, nouveau mot de passe, appareils déconnectés, avis envoyé', { skip }, async () => {
  const id = 'oumou.http@example.com';
  const old = await signup(id, 'Oumou');
  // Adresse inconnue : même réponse, aucun code.
  const n = sender.sent.length;
  const ghost = await call('POST', '/api/auth/recover/start', { identifier: 'inconnu.http@example.com', country: 'GN', locale: 'fr' });
  assert.deepEqual([ghost.status, ghost.json.status, sender.sent.length], [200, 'code_sent', n]);

  assert.equal((await call('POST', '/api/auth/recover/start', { identifier: id, country: 'GN', locale: 'fr' })).status, 200);
  const code = sender.last().code;
  const done = await call('POST', '/api/auth/recover/finish', { identifier: id, country: 'GN', code, password: 'nouveau-mot-solide' });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal((await call('GET', '/api/me', undefined, old)).status, 401); // ancien appareil déconnecté dès la requête suivante
  assert.equal((await call('GET', '/api/me', undefined, done.cookie)).status, 200);
  assert.deepEqual(sender.notices.at(-1), { kind: 'email', to: id, notice: 'password_changed' });
  // Code déjà utilisé : refusé ; ancien mot de passe refusé, nouveau accepté.
  assert.notEqual((await call('POST', '/api/auth/recover/finish', { identifier: id, country: 'GN', code, password: 'encore-un-autre' })).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { identifier: id, country: 'GN', password: 'motdepasse-solide' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { identifier: id, country: 'GN', password: 'nouveau-mot-solide' })).status, 200);
});

test('B-11 : changement d\'e-mail — code au nouveau canal, ancien averti, connexion avec le nouveau seulement', { skip }, async () => {
  const cookie = await signup('ibrahima.old@example.com', 'Ibrahima');
  const taken = await call('POST', '/api/account/channel/start', { identifier: 'awa.http@example.com', country: 'GN' }, cookie);
  const n = sender.sent.length;
  assert.equal(taken.status, 200); assert.equal(sender.sent.length, n); // adresse déjà prise : aucun code ne part, rien n'est révélé

  assert.equal((await call('POST', '/api/account/channel/start', { identifier: 'ibrahima.new@example.com', country: 'GN' }, cookie)).status, 200);
  assert.equal(sender.last().to, 'ibrahima.new@example.com');
  const wrong = await call('POST', '/api/account/channel/confirm', { identifier: 'ibrahima.new@example.com', country: 'GN', code: sender.last().code === '000000' ? '111111' : '000000' }, cookie);
  assert.equal(wrong.json.error, 'wrong_code');
  const ok = await call('POST', '/api/account/channel/confirm', { identifier: 'ibrahima.new@example.com', country: 'GN', code: sender.last().code }, cookie);
  assert.deepEqual(ok.json, { kind: 'email', replaced: true });
  assert.deepEqual(sender.notices.at(-1), { kind: 'email', to: 'ibrahima.old@example.com', notice: 'channel_changed' });

  const list = await call('GET', '/api/account/channels', undefined, cookie);
  assert.deepEqual(list.json, [{ kind: 'email', masked: 'i***@example.com' }]);
  assert.equal((await call('POST', '/api/auth/login', { identifier: 'ibrahima.old@example.com', country: 'GN', password: 'motdepasse-solide' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { identifier: 'ibrahima.new@example.com', country: 'GN', password: 'motdepasse-solide' })).status, 200);

  // Ajout d'un numéro WhatsApp au même compte : deux canaux vérifiés.
  await db.query('DELETE FROM rate_limit_counters'); // tous les tests partagent l'adresse 127.0.0.1 (limite : 10 codes par heure)
  const st = await call('POST', '/api/account/channel/start', { identifier: '622 11 22 33', country: 'GN' }, cookie);
  assert.equal(st.status, 200, JSON.stringify(st.json));
  assert.equal(sender.last().kind, 'whatsapp');
  const add = await call('POST', '/api/account/channel/confirm', { identifier: '622 11 22 33', country: 'GN', code: sender.last().code }, cookie);
  assert.deepEqual(add.json, { kind: 'phone', replaced: false });
  assert.equal((await call('GET', '/api/account/channels', undefined, cookie)).json.length, 2);
});
