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
import crypto from 'node:crypto';
import { signRs256 } from '../src/core/jwt.ts';
import os from 'node:os';
import path from 'node:path';
import { LocalStore } from '../src/infra/storage.ts';

// Faux fournisseur OIDC (façon Google) et faux Facebook, sur un serveur local : aucune requête vers l'extérieur.
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const fake = { nonce: '', sub: 'google-sub-1', email: 'awa.http@example.com', emailVerified: true, fbId: 'fb-1', fbEmail: 'nouvelle.fb@example.com', lastTokenForm: null as URLSearchParams | null };
let fakeBase = '', fakeServer: http.Server;
async function startFake() {
  fakeServer = http.createServer(async (q, s) => {
    const u = new URL(q.url ?? '/', 'http://x');
    let body = ''; for await (const c of q) body += c;
    s.setHeader('content-type', 'application/json');
    if (u.pathname === '/jwks') return s.end(JSON.stringify({ keys: [jwk] }));
    if (u.pathname === '/google/token') {
      fake.lastTokenForm = new URLSearchParams(body);
      const now = Math.floor(clock.now().getTime() / 1000);
      return s.end(JSON.stringify({ id_token: signRs256({ iss: 'https://accounts.google.com', aud: 'google-client', sub: fake.sub, email: fake.email, email_verified: fake.emailVerified, given_name: 'Awa', nonce: fake.nonce, iat: now, exp: now + 600 }, 'k1', rsa.privateKey) }));
    }
    if (u.pathname === '/fb/token') return s.end(JSON.stringify({ access_token: 'fb-access' }));
    if (u.pathname === '/fb/me') return s.end(JSON.stringify(u.searchParams.get('appsecret_proof') === crypto.createHmac('sha256', 'fb-secret').update('fb-access').digest('hex') ? { id: fake.fbId, name: 'Nouvelle', email: fake.fbEmail } : { error: 'proof' }));
    s.statusCode = 404; s.end('{}');
  });
  await new Promise<void>(ok => fakeServer.listen(0, '127.0.0.1', ok));
  fakeBase = `http://127.0.0.1:${(fakeServer.address() as AddressInfo).port}`;
}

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
  const env = { NODE_ENV: 'production', DATABASE_URL: URL_!, APP_ORIGIN: ORIGIN, CODE_SECRET: SECRET, IDV_FINGERPRINT_SECRET: SECRET, OAUTH_STATE_SECRET: SECRET, WHATSAPP_ENABLED: '1', CERTIFICATION_OPEN: '1' };
  await startFake();
  const app = await compose(env, { sender, clock, store: new LocalStore({ dir: path.join(os.tmpdir(), `ghttp-${process.pid}`), secret: SECRET }), oauthProviders: {
    google: { clientId: 'google-client', clientSecret: 'google-secret', endpoints: { auth: 'https://accounts.example/auth', token: `${fakeBase}/google/token`, jwks: `${fakeBase}/jwks` } },
    facebook: { clientId: 'fb-app', clientSecret: 'fb-secret', endpoints: { auth: 'https://fb.example/dialog', token: `${fakeBase}/fb/token`, me: `${fakeBase}/fb/me` } },
  } });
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
after(async () => { if (skip) return; await closeServer(); await db.end(); fakeServer.close(); });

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

async function oauthStart(p: string) {
  const r = await fetch(`${base}/api/auth/oauth/${p}/start?locale=fr`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location')!);
  const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
  assert.match(r.headers.get('set-cookie')!, /HttpOnly; Secure; SameSite=None/);
  return { state: loc.searchParams.get('state')!, nonce: loc.searchParams.get('nonce') ?? '', loc, cookie };
}
async function oauthBack(p: string, q: Record<string, string>, cookie?: string) {
  const r = await fetch(`${base}/api/auth/oauth/${p}/callback?${new URLSearchParams(q)}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const cookies = r.headers.getSetCookie();
  return { status: r.status, location: r.headers.get('location'), session: cookies.find(c => c.startsWith('__Host-guiggol_session=') && !c.includes('Max-Age=0'))?.split(';')[0], pending: cookies.find(c => c.startsWith('__Host-guiggol_oauth_pending=') && !c.includes('Max-Age=0'))?.split(';')[0] };
}

test('B-14c : Google — PKCE, state, id_token vérifié ; adresse vérifiée rattachée au compte existant', { skip }, async () => {
  assert.deepEqual((await call('GET', '/api/auth/oauth/providers')).json, { providers: ['facebook', 'google'], whatsapp: true });
  const s1 = await oauthStart('google');
  assert.equal(s1.loc.searchParams.get('code_challenge_method'), 'S256');
  // Sans le cookie d'état (attaque CSRF de connexion) : refusé.
  assert.equal((await oauthBack('google', { code: 'c', state: s1.state })).location, '/connexion?oauth_error=state');
  // Mauvais nonce dans le jeton : refusé.
  fake.nonce = 'autre';
  assert.equal((await oauthBack('google', { code: 'c', state: s1.state }, s1.cookie)).location, '/connexion?oauth_error=provider');
  const s2 = await oauthStart('google'); fake.nonce = s2.nonce;
  const ok = await oauthBack('google', { code: 'c', state: s2.state }, s2.cookie);
  assert.equal(ok.location, '/suite'); assert.ok(ok.session);
  assert.ok(fake.lastTokenForm?.get('code_verifier'));
  assert.equal((await call('GET', '/api/me', undefined, ok.session)).json.displayName, 'Awa');
  // Seconde fois : retrouvé par l'identifiant Google.
  const s3 = await oauthStart('google'); fake.nonce = s3.nonce;
  assert.equal((await oauthBack('google', { code: 'c', state: s3.state }, s3.cookie)).location, '/suite');
  const [a] = await db.query("SELECT count(*)::int AS n FROM audit_events WHERE action = 'account.oauth_linked'");
  assert.equal(a!.n, 1);
});

test('B-14c : Facebook — nouveau compte : date de naissance et accord obligatoires, puis connecté', { skip }, async () => {
  const s1 = await oauthStart('facebook');
  const back = await oauthBack('facebook', { code: 'c', state: s1.state }, s1.cookie);
  assert.equal(back.location, '/completer'); assert.ok(back.pending); assert.equal(back.session, undefined);
  assert.deepEqual((await call('GET', '/api/auth/oauth/pending', undefined, back.pending)).json, { provider: 'facebook', displayName: 'Nouvelle', hasEmail: true });
  const minor = await call('POST', '/api/auth/oauth/complete', { displayName: 'Nouvelle', birthDate: '2012-01-01', country: 'FR', acceptedTerms: true }, back.pending);
  assert.deepEqual([minor.status, minor.json.error], [403, 'must_be_adult']);
  const done = await call('POST', '/api/auth/oauth/complete', { displayName: 'Nouvelle', birthDate: '1992-04-04', country: 'FR', acceptedTerms: true }, back.pending);
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal((await call('GET', '/api/me', undefined, done.cookie)).json.displayName, 'Nouvelle');
  // Le même compte Facebook ne crée pas un deuxième compte.
  const s2 = await oauthStart('facebook');
  assert.equal((await oauthBack('facebook', { code: 'c', state: s2.state }, s2.cookie)).location, '/suite');
  assert.equal((await call('POST', '/api/auth/oauth/complete', { displayName: 'X', birthDate: '1992-04-04', country: 'FR', acceptedTerms: true }, back.pending)).status, 409);
});

test('D-087 : appli native — connexion Google dans le navigateur du téléphone, retour lié à l\'appli', { skip }, async () => {
  // 1. L'appli demande l'adresse de connexion : cookie de liaison posé dans l'appli seulement.
  const init = await call('POST', '/api/auth/oauth/app/start', { provider: 'google', locale: 'fr' });
  assert.equal(init.status, 200, JSON.stringify(init.json));
  const bind = init.cookie!; assert.match(bind, /^__Host-guiggol_app_bind=/);
  const url = new URL(init.json.url as string);
  assert.equal(url.origin + url.pathname, `${ORIGIN}/api/auth/oauth/google/start`);
  // 2. Le navigateur du téléphone (sans le cookie de l'appli) suit la même route start.
  const r = await fetch(`${base}${url.pathname}${url.search}`, { redirect: 'manual' });
  const loc = new URL(r.headers.get('location')!); const stCookie = r.headers.get('set-cookie')!.split(';')[0]!;
  fake.nonce = loc.searchParams.get('nonce')!;
  // 3. Retour du fournisseur : lien vers l'appli, aucune session posée dans le navigateur.
  const back = await oauthBack('google', { code: 'c', state: loc.searchParams.get('state')! }, stCookie);
  assert.equal(back.session, undefined);
  const deep = new URL(back.location!);
  assert.equal(deep.protocol, 'com.guiggol.app:'); assert.equal(deep.host, 'auth');
  const h = deep.searchParams.get('h')!;
  assert.ok(h && !h.includes(fake.sub), 'relais chiffré');
  // 4. Sans le cookie de l'appli (lien intercepté) : refusé.
  assert.equal((await call('POST', '/api/auth/oauth/app/finish', { h })).status, 401);
  assert.equal((await call('POST', '/api/auth/oauth/app/finish', { h }, '__Host-guiggol_app_bind=autre-liaison-xxxxxxxxxxxxxxxxxxxx')).status, 401);
  // 5. Dans l'appli : session posée, une seule fois (le cookie de liaison est effacé).
  const fin = await fetch(`${base}/api/auth/oauth/app/finish`, { method: 'POST', headers: { origin: ORIGIN, 'x-guiggol-request': '1', 'content-type': 'application/json', cookie: bind }, body: JSON.stringify({ h }) });
  assert.equal(fin.status, 200);
  assert.deepEqual(await fin.json(), { next: '/suite' });
  const set = fin.headers.getSetCookie();
  assert.ok(set.some(c => c.startsWith('__Host-guiggol_app_bind=;') && c.includes('Max-Age=0')));
  const session = set.find(c => c.startsWith('__Host-guiggol_session=') && !c.includes('Max-Age=0'))!.split(';')[0]!;
  assert.equal((await call('GET', '/api/me', undefined, session)).json.displayName, 'Awa');
  // 6. Refus chez le fournisseur : retour dans l'appli avec le code d'erreur.
  const r2 = await fetch(`${base}${url.pathname}${url.search}`, { redirect: 'manual' });
  const st2 = new URL(r2.headers.get('location')!).searchParams.get('state')!;
  const cancel = await oauthBack('google', { error: 'access_denied', state: st2 }, r2.headers.get('set-cookie')!.split(';')[0]!);
  assert.equal(cancel.location, 'com.guiggol.app://auth?error=cancelled');
  // Adresse start sans liaison valide : flux web normal.
  const plain = await fetch(`${base}/api/auth/oauth/google/start?locale=fr&app=court`, { redirect: 'manual' });
  fake.nonce = new URL(plain.headers.get('location')!).searchParams.get('nonce')!;
  const web = await oauthBack('google', { code: 'c', state: new URL(plain.headers.get('location')!).searchParams.get('state')! }, plain.headers.get('set-cookie')!.split(';')[0]!);
  assert.equal(web.location, '/suite');
});

test('D-087 : appli native — nouveau compte Facebook : « Compléter mon profil » dans l\'appli', { skip }, async () => {
  fake.fbId = 'fb-app-2'; fake.fbEmail = 'app.fb@example.com';
  const init = await call('POST', '/api/auth/oauth/app/start', { provider: 'facebook', locale: 'en' });
  const url = new URL(init.json.url as string);
  const r = await fetch(`${base}${url.pathname}${url.search}`, { redirect: 'manual' });
  const back = await oauthBack('facebook', { code: 'c', state: new URL(r.headers.get('location')!).searchParams.get('state')! }, r.headers.get('set-cookie')!.split(';')[0]!);
  assert.equal(back.pending, undefined);
  const h = new URL(back.location!).searchParams.get('h')!;
  const fin = await fetch(`${base}/api/auth/oauth/app/finish`, { method: 'POST', headers: { origin: ORIGIN, 'x-guiggol-request': '1', 'content-type': 'application/json', cookie: init.cookie! }, body: JSON.stringify({ h }) });
  assert.deepEqual(await fin.json(), { next: '/completer' });
  const pending = fin.headers.getSetCookie().find(c => c.startsWith('__Host-guiggol_oauth_pending='))!.split(';')[0]!;
  assert.deepEqual((await call('GET', '/api/auth/oauth/pending', undefined, pending)).json, { provider: 'facebook', displayName: 'Nouvelle', hasEmail: true });
  // Fournisseur non configuré : refusé dès le départ.
  assert.equal((await call('POST', '/api/auth/oauth/app/start', { provider: 'apple', locale: 'fr' })).status, 404);
  assert.equal((await call('POST', '/api/auth/oauth/app/start', { provider: 'twitter', locale: 'fr' })).status, 400);
});

test('B-14 : journal d\'audit rempli, sans e-mail ni numéro ; Apple : POST d\'un autre site accepté, mais state exigé', { skip }, async () => {
  const rows = await db.query('SELECT action, metadata::text AS m FROM audit_events');
  const actions = new Set(rows.map(r => r.action as string));
  for (const a of ['account.created', 'session.login', 'couple.created', 'couple.joined', 'session.revoked', 'account.password_reset', 'account.channel_changed']) assert.ok(actions.has(a), a);
  assert.ok(!rows.some(r => /@|\+\d{6,}/.test(String(r.m))), 'aucune adresse ni numéro dans les métadonnées');
  const r = await fetch(`${base}/api/auth/oauth/apple/callback`, { method: 'POST', redirect: 'manual', headers: { origin: 'https://appleid.apple.com', 'content-type': 'application/x-www-form-urlencoded' }, body: 'code=x&state=y' });
  assert.deepEqual([r.status, r.headers.get('location')], [302, '/connexion?oauth_error=state']);
});
