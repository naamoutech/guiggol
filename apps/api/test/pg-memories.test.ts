// Phase 2 sur une vraie base et un vrai serveur HTTP : souvenirs, photos, partage, révocation, séparation,
// export, suppression du compte. Revue inter-comptes (B-22) : un tiers ou un partenaire non autorisé obtient
// toujours « introuvable ». Lancé par db/run-api-tests.sh (NestJS puis node:http).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Pool } from '../src/infra/pg.ts';
import { compose, type App } from '../src/compose.ts';
import { createNestApp } from '../src/nest/main.ts';
import { createHandler } from '../src/http/server.ts';
import { CapturingSender, TestClock } from '../src/app/memory.ts';
import { LocalStore } from '../src/infra/storage.ts';

const URL_ = process.env.PG_TEST_URL;
const skip = !URL_ && 'PG_TEST_URL absent (lancer db/run-api-tests.sh)';
const ORIGIN = 'https://app.guiggol.com', SECRET = 'm'.repeat(40);
const IMPL = process.env.API_IMPL === 'http' ? 'http' : 'nest';
const sender = new CapturingSender();
const clock = new TestClock(new Date());
const pushed: { endpoint: string; title: string; body: string; url: string; tag: string }[] = [];
let app: App, db: Pool, base: string, closeServer: () => Promise<void>, dir: string, store: LocalStore;

before(async () => {
  if (skip) return;
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gmem-'));
  store = new LocalStore({ dir, secret: SECRET, now: () => clock.now() });
  app = await compose({ NODE_ENV: 'production', DATABASE_URL: URL_!, APP_ORIGIN: ORIGIN, CODE_SECRET: SECRET, IDV_FINGERPRINT_SECRET: SECRET, OAUTH_STATE_SECRET: SECRET, TRUST_PROXY: 'cloudflare', CERTIFICATION_OPEN: '1' }, { sender, clock, store, oauthProviders: {}, push: { publicKey: 'BKEYtest', send: async (sub, p) => { pushed.push({ endpoint: sub.endpoint, ...p }); return sub.endpoint.endsWith('/gone') ? 'gone' : 'ok'; } } });
  db = app.db;
  if (IMPL === 'nest') {
    const nest = await createNestApp(app); await nest.listen(0, '127.0.0.1');
    base = (await nest.getUrl()).replace('[::1]', '127.0.0.1'); closeServer = () => nest.close();
  } else {
    const h = createHandler(app); const server = http.createServer((q, s) => void h(q, s));
    await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; closeServer = () => new Promise(ok => server.close(() => ok()));
  }
});
after(async () => { if (skip) return; await closeServer(); await db.end(); await fs.rm(dir, { recursive: true, force: true }); });

let ipN = 0;
async function call(method: string, p: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { origin: ORIGIN, 'x-guiggol-request': '1', 'cf-connecting-ip': `10.0.${ipN >> 8}.${ipN & 255}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const r = await fetch(base + p, { method, headers, body: body === undefined ? null : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text();
  let json: Record<string, any> = {}; try { json = text ? JSON.parse(text) : {}; } catch { /* corps non JSON */ }
  return { status: r.status, json, headers: r.headers };
}
async function signup(identifier: string, name: string, password = 'motdepasse-solide') {
  ipN++;
  const s = await call('POST', '/api/auth/signup', { identifier, country: 'GN', displayName: name, birthDate: '1994-05-02', password, locale: 'fr', acceptedTerms: true });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const r = await fetch(base + '/api/auth/verify', { method: 'POST', headers: { origin: ORIGIN, 'x-guiggol-request': '1', 'content-type': 'application/json', 'cf-connecting-ip': `10.0.${ipN >> 8}.${ipN & 255}` }, body: JSON.stringify({ identifier, country: 'GN', code: sender.last().code }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
  return { cookie, id: (await call('GET', '/api/me', undefined, cookie)).json.id as string };
}
async function pair(tag: string) {
  const a = await signup(`a.${tag}@example.com`, 'Awa'), b = await signup(`b.${tag}@example.com`, 'Moussa');
  const c = await call('POST', '/api/couple', {}, a.cookie); assert.equal(c.status, 200, JSON.stringify(c.json));
  const inv = await call('POST', '/api/couple/invitations', {}, a.cookie); assert.equal(inv.status, 200, JSON.stringify(inv.json));
  const link = inv.json.link as string;
  assert.equal((await call('POST', '/api/couple/join', { token: link.split('#')[1] }, b.cookie)).status, 200);
  return { a, b };
}
/** JPEG minimal (comme une photo réencodée par le navigateur, sans métadonnées). */
const photoBytes = (seed: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]), Buffer.from(seed), Buffer.from([0xff, 0xda, 0x00, 0x02, 0xff, 0xd9])]);
const meta = (b: Buffer) => ({ type: 'image/jpeg', size: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') });
async function upload(u: { url: string; headers: Record<string, string> }, data: Buffer) {
  return (await fetch(base + u.url, { method: 'PUT', headers: u.headers, body: data })).status;
}

test('souvenir : personnel par défaut, invisible pour le partenaire et pour un tiers (B-15, B-17, B-22)', { skip }, async () => {
  const { a, b } = await pair('perso');
  const third = await signup('tiers.perso@example.com', 'Tiers');
  const m = await call('POST', '/api/memories', { title: 'Plage de Roum', note: 'Premier voyage', visibility: 'personal' }, a.cookie);
  assert.equal(m.status, 200, JSON.stringify(m.json));
  const id = m.json.id as string;
  const mine = await call('GET', '/api/memories', undefined, a.cookie);
  assert.deepEqual(mine.json.items.map((x: any) => [x.title, x.visibility, x.state, x.mine]), [['Plage de Roum', 'personal', 'saved', true]]);
  for (const who of [b, third]) {
    assert.deepEqual((await call('GET', '/api/memories', undefined, who.cookie)).json.items, []);
    assert.equal((await call('GET', `/api/memories/${id}`, undefined, who.cookie)).status, 404);
    for (const [method, p, body] of [['POST', `/api/memories/${id}/share`, {}], ['POST', `/api/memories/${id}/revoke`, {}], ['DELETE', `/api/memories/${id}`, undefined], ['POST', `/api/memories/${id}`, { title: 'piraté', version: 1 }]] as const) {
      assert.equal((await call(method, p, body, who.cookie)).status, 404, `${method} ${p} par un autre compte`);
    }
  }
  assert.equal((await call('GET', '/api/memories')).status, 401, 'sans session');
  assert.equal((await call('GET', `/api/memories/${id}`, undefined, a.cookie)).json.title, 'Plage de Roum');
  // Portée « couple » sans couple : refusée, rien n'est créé.
  const solo = await call('POST', '/api/memories', { title: 'Seul', visibility: 'couple' }, third.cookie);
  assert.deepEqual([solo.status, solo.json.error], [409, 'owner_has_no_couple']);
  assert.deepEqual((await call('GET', '/api/memories', undefined, third.cookie)).json.items, []);
  // Champ inconnu refusé (aucun propriétaire choisi par le client).
  assert.equal((await call('POST', '/api/memories', { title: 'x', visibility: 'personal', ownerId: b.id }, a.cookie)).json.error, 'invalid_ownerId');
});

test('photo : envoi direct signé, « Sauvegardé » seulement après vérification, lien court, bucket privé (B-16, T-003)', { skip }, async () => {
  const { a, b } = await pair('photo');
  const data = photoBytes('photo-1');
  const m = await call('POST', '/api/memories', { title: 'Mariage', visibility: 'personal', photo: meta(data) }, a.cookie);
  assert.equal(m.status, 200, JSON.stringify(m.json));
  const id = m.json.id as string;
  assert.equal(m.json.upload.method, 'PUT');
  assert.equal((await call('GET', '/api/memories', undefined, a.cookie)).json.items[0].state, 'pending');
  assert.deepEqual([(await call('POST', `/api/memories/${id}/complete`, {}, a.cookie)).json.error], ['upload_missing'], 'rien reçu : pas « sauvegardé »');
  assert.equal((await call('POST', `/api/memories/${id}/share`, {}, a.cookie)).json.error, 'not_saved_yet');
  assert.equal((await call('GET', `/api/memories/${id}/photo`, undefined, a.cookie)).status, 404);

  assert.equal(await upload(m.json.upload, data), 200);
  assert.equal((await call('POST', `/api/memories/${id}/complete`, {}, b.cookie)).status, 404, 'seul le propriétaire confirme');
  const done = await call('POST', `/api/memories/${id}/complete`, {}, a.cookie);
  assert.deepEqual([done.status, done.json.state], [200, 'saved']);
  const list = await call('GET', '/api/memories', undefined, a.cookie);
  assert.deepEqual([list.json.items[0].state, list.json.items[0].photo.type, list.json.usage.bytes], ['saved', 'image/jpeg', data.length]);

  const redirect = await call('GET', `/api/memories/${id}/photo`, undefined, a.cookie);
  assert.equal(redirect.status, 302);
  const signed = redirect.headers.get('location')!;
  assert.match(signed, /^\/api\/store\/m\/.+\?m=GET&e=\d+&s=/);
  assert.deepEqual(Buffer.from(await (await fetch(base + signed)).arrayBuffer()), data);
  assert.equal((await fetch(base + signed.split('?')[0])).status, 403, 'sans signature : refusé (bucket privé)');
  assert.equal((await call('GET', `/api/memories/${id}/photo`, undefined, b.cookie)).status, 404, 'partenaire : photo personnelle introuvable');
  clock.advance(301_000);
  try { assert.equal((await fetch(base + signed)).status, 403, 'lien expiré après 5 minutes'); } finally { clock.advance(-301_000); }
});

test('photo : empreinte fausse, faux type ou position GPS → refusée et effacée', { skip }, async () => {
  const a = await signup('controle.photo@example.com', 'Kadi');
  const good = photoBytes('vraie');
  const m1 = await call('POST', '/api/memories', { title: 'Empreinte', visibility: 'personal', photo: meta(good) }, a.cookie);
  await upload(m1.json.upload, photoBytes('autre'));
  assert.deepEqual([(await call('POST', `/api/memories/${m1.json.id}/complete`, {}, a.cookie)).json.error], ['integrity_check_failed']);
  assert.equal((await call('GET', '/api/memories', undefined, a.cookie)).json.items.find((x: any) => x.id === m1.json.id).state, 'failed');
  assert.equal(await store.head(`m/${a.id}/${m1.json.id}`), null, 'fichier refusé effacé');

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
  const m2 = await call('POST', '/api/memories', { title: 'Faux', visibility: 'personal', photo: meta(svg) }, a.cookie);
  await upload(m2.json.upload, svg);
  assert.equal((await call('POST', `/api/memories/${m2.json.id}/complete`, {}, a.cookie)).json.error, 'unsupported_type');

  // JPEG contenant un pointeur GPS dans l'EXIF.
  const tiff = Buffer.from('4949' + '2a00' + '08000000' + '0100' + '2588' + '0400' + '01000000' + '1a000000' + '00000000', 'hex');
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const gps = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, app1.length + 2]), app1, Buffer.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  const m3 = await call('POST', '/api/memories', { title: 'GPS', visibility: 'personal', photo: meta(gps) }, a.cookie);
  await upload(m3.json.upload, gps);
  assert.equal((await call('POST', `/api/memories/${m3.json.id}/complete`, {}, a.cookie)).json.error, 'location_metadata');

  const big = await call('POST', '/api/memories', { title: 'Trop gros', visibility: 'personal', photo: { ...meta(good), size: 16 * 1024 * 1024 } }, a.cookie);
  assert.deepEqual([big.status, big.json.error], [400, 'invalid_photo.size']);
  const video = await call('POST', '/api/memories', { title: 'Vidéo', visibility: 'personal', photo: { ...meta(good), type: 'video/mp4' } }, a.cookie);
  assert.equal(video.json.error, 'invalid_photo.type');
});

test('partage et retrait : le partenaire voit, puis ne voit plus ; « Voir comme mon partenaire » (B-18, T-004)', { skip }, async () => {
  const { a, b } = await pair('partage');
  const other = await pair('autre-couple');
  const data = photoBytes('partage');
  const m = await call('POST', '/api/memories', { title: 'Anniversaire', visibility: 'couple', photo: meta(data) }, a.cookie);
  const id = m.json.id as string;
  await upload(m.json.upload, data);
  await call('POST', `/api/memories/${id}/complete`, {}, a.cookie);
  const p1 = await call('POST', '/api/memories', { title: 'Journal intime', visibility: 'personal' }, a.cookie);

  const seen = await call('GET', '/api/memories', undefined, b.cookie);
  assert.deepEqual(seen.json.items.map((x: any) => [x.title, x.mine, x.visibility]), [['Anniversaire', false, 'couple']]);
  assert.equal((await call('GET', `/api/memories/${id}/photo`, undefined, b.cookie)).status, 302);
  for (const who of [other.a, other.b]) {
    assert.equal((await call('GET', `/api/memories/${id}`, undefined, who.cookie)).status, 404, 'autre couple');
    assert.equal((await call('GET', `/api/memories/${id}/photo`, undefined, who.cookie)).status, 404);
  }
  // Le partenaire ne peut ni modifier, ni retirer, ni supprimer, ni repartager.
  for (const [method, p, body] of [['POST', `/api/memories/${id}/revoke`, {}], ['DELETE', `/api/memories/${id}`, undefined], ['POST', `/api/memories/${id}`, { title: 'modifié', version: 1 }], ['POST', `/api/memories/${id}/share`, {}]] as const) {
    assert.equal((await call(method, p, body, b.cookie)).status, 404, `${method} ${p} par le partenaire`);
  }
  const view = await call('GET', '/api/memories/partner-view', undefined, a.cookie);
  assert.deepEqual(view.json.items.map((x: any) => x.title), ['Anniversaire']);

  assert.equal((await call('POST', `/api/memories/${id}/revoke`, {}, a.cookie)).json.visibility, 'personal');
  assert.deepEqual((await call('GET', '/api/memories', undefined, b.cookie)).json.items, []);
  assert.equal((await call('GET', `/api/memories/${id}`, undefined, b.cookie)).status, 404);
  assert.equal((await call('GET', `/api/memories/${id}/photo`, undefined, b.cookie)).status, 404, 'T-004 : accès refusé après retrait');
  assert.deepEqual((await call('GET', '/api/memories/partner-view', undefined, a.cookie)).json.items, []);

  // Partage explicite après coup, idempotent.
  assert.equal((await call('POST', `/api/memories/${p1.json.id}/share`, {}, a.cookie)).status, 200);
  assert.equal((await call('POST', `/api/memories/${p1.json.id}/share`, {}, a.cookie)).status, 200);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM share_grants WHERE resource_id = $1 AND revoked_at IS NULL', [p1.json.id]))[0]!.n, 1);
});

test('modification : version périmée refusée (« Conflit »), jamais écrasée en silence', { skip }, async () => {
  const a = await signup('conflit@example.com', 'Aïcha');
  const id = (await call('POST', '/api/memories', { title: 'V1', visibility: 'personal' }, a.cookie)).json.id;
  assert.deepEqual((await call('POST', `/api/memories/${id}`, { title: 'V2 téléphone', version: 1 }, a.cookie)).json, { version: 2 });
  const stale = await call('POST', `/api/memories/${id}`, { title: 'V2 ordinateur', version: 1 }, a.cookie);
  assert.deepEqual([stale.status, stale.json.error], [409, 'conflict']);
  assert.equal((await call('GET', `/api/memories/${id}`, undefined, a.cookie)).json.title, 'V2 téléphone');
});

test('suppression d’un souvenir : retiré pour les deux, photo effacée du stockage (B-19)', { skip }, async () => {
  const { a, b } = await pair('suppr');
  const data = photoBytes('suppr');
  const m = await call('POST', '/api/memories', { title: 'À effacer', visibility: 'couple', photo: meta(data) }, a.cookie);
  await upload(m.json.upload, data); await call('POST', `/api/memories/${m.json.id}/complete`, {}, a.cookie);
  assert.ok(await store.head(`m/${a.id}/${m.json.id}`));
  assert.equal((await call('DELETE', `/api/memories/${m.json.id}`, undefined, a.cookie)).status, 200);
  assert.deepEqual((await call('GET', '/api/memories', undefined, b.cookie)).json.items, []);
  assert.deepEqual((await call('GET', '/api/memories', undefined, a.cookie)).json.items, []);
  assert.equal(await store.head(`m/${a.id}/${m.json.id}`), null, 'objet effacé');
  assert.equal((await call('GET', `/api/memories/${m.json.id}`, undefined, a.cookie)).status, 404);
  assert.equal((await call('DELETE', `/api/memories/${m.json.id}`, undefined, a.cookie)).status, 404);
});

test('certification en retard : plus d’ajout ni de partage, mais le retrait reste toujours possible', { skip }, async () => {
  const { a, b } = await pair('retard');
  const id = (await call('POST', '/api/memories', { title: 'Partagé', visibility: 'couple' }, a.cookie)).json.id;
  clock.advance(11 * 86400_000);
  try {
    assert.equal((await call('POST', '/api/memories', { title: 'Nouveau', visibility: 'personal' }, a.cookie)).json.error, 'certification_required');
    assert.equal((await call('POST', `/api/memories/${id}/revoke`, {}, a.cookie)).status, 200);
    assert.deepEqual((await call('GET', '/api/memories', undefined, b.cookie)).json.items, []);
    assert.equal((await call('GET', '/api/memories', undefined, a.cookie)).status, 200, 'tout reste lisible');
  } finally { clock.advance(-11 * 86400_000); }
});

test('export : seulement ce qui m’appartient, liens de photos vérifiables (B-20)', { skip }, async () => {
  const { a, b } = await pair('export');
  const data = photoBytes('export');
  const m = await call('POST', '/api/memories', { title: 'Mon souvenir', visibility: 'couple', photo: meta(data) }, a.cookie);
  await upload(m.json.upload, data); await call('POST', `/api/memories/${m.json.id}/complete`, {}, a.cookie);
  await call('POST', '/api/memories', { title: 'Souvenir de Moussa', visibility: 'couple' }, b.cookie);
  const ex = await call('GET', '/api/account/export', undefined, a.cookie);
  assert.equal(ex.status, 200);
  assert.match(ex.headers.get('content-disposition') ?? '', /attachment; filename="guiggol-export.json"/);
  assert.equal(ex.json.format, 'guiggol-export-v1');
  assert.match(ex.json.readme, /partenaire/);
  assert.deepEqual(ex.json.memories.map((x: any) => [x.title, x.sharedWithPartner]), [['Mon souvenir', true]]);
  assert.deepEqual(ex.json.channels.map((c: any) => c.value), ['a.export@example.com']);
  const photo = ex.json.memories[0].photo;
  const file = Buffer.from(await (await fetch(base + photo.download)).arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(file).digest('hex'), photo.sha256);
  assert.ok(!JSON.stringify(ex.json).includes('motdepasse'), 'aucun mot de passe ni empreinte de mot de passe');
});

test('quitter l’espace couple : partages coupés, chacun garde ses souvenirs, nouvel espace possible (D-024)', { skip }, async () => {
  const { a, b } = await pair('separation');
  await call('POST', '/api/memories', { title: 'De Awa', visibility: 'couple' }, a.cookie);
  await call('POST', '/api/memories', { title: 'De Moussa', visibility: 'couple' }, b.cookie);
  assert.equal((await call('GET', '/api/memories', undefined, b.cookie)).json.items.length, 2);
  assert.equal((await call('POST', '/api/couple/leave', {}, b.cookie)).status, 200);
  assert.deepEqual((await call('GET', '/api/memories', undefined, a.cookie)).json.items.map((x: any) => [x.title, x.visibility]), [['De Awa', 'personal']]);
  assert.deepEqual((await call('GET', '/api/memories', undefined, b.cookie)).json.items.map((x: any) => [x.title, x.visibility]), [['De Moussa', 'personal']]);
  assert.equal((await call('GET', '/api/me', undefined, a.cookie)).json.couple, null);
  assert.equal((await call('POST', '/api/couple/leave', {}, a.cookie)).json.error, 'no_couple');
  assert.equal((await call('POST', '/api/couple', {}, a.cookie)).status, 200, 'nouvel espace possible');
});

test('suppression du compte : confirmation, accès coupé, contenus retirés chez le partenaire, e-mail libéré (D-023)', { skip }, async () => {
  const { a, b } = await pair('compte');
  const data = photoBytes('compte');
  const m = await call('POST', '/api/memories', { title: 'Photo de Awa', visibility: 'couple', photo: meta(data) }, a.cookie);
  await upload(m.json.upload, data); await call('POST', `/api/memories/${m.json.id}/complete`, {}, a.cookie);
  await call('POST', '/api/memories', { title: 'Souvenir de Moussa', visibility: 'couple' }, b.cookie);

  assert.equal((await call('POST', '/api/account/delete', { word: 'OUI', password: 'motdepasse-solide' }, a.cookie)).json.error, 'confirmation_mismatch');
  assert.equal((await call('POST', '/api/account/delete', { word: 'supprimer', password: 'mauvais' }, a.cookie)).status, 401);
  const del = await call('POST', '/api/account/delete', { word: 'supprimer', password: 'motdepasse-solide' }, a.cookie);
  assert.equal(del.status, 200);
  assert.match(del.headers.get('set-cookie') ?? '', /Max-Age=0/);
  assert.equal((await call('GET', '/api/me', undefined, a.cookie)).status, 401, 'session coupée');
  assert.deepEqual((await call('GET', '/api/memories', undefined, b.cookie)).json.items.map((x: any) => x.title), ['Souvenir de Moussa'], 'le partenaire garde ses souvenirs, ceux de Awa disparaissent');
  assert.equal(await store.head(`m/${a.id}/${m.json.id}`), null, 'photo effacée du stockage');
  const [u] = await db.query('SELECT status, display_name FROM users WHERE id = $1', [a.id]);
  assert.deepEqual(u, { status: 'deleted', display_name: '-' });
  const again = await signup('a.compte@example.com', 'Awa');
  assert.notEqual(again.id, a.id, 'l’adresse est de nouveau libre pour un nouveau compte');

  // Purge définitive après 30 jours.
  clock.advance(31 * 86400_000);
  try {
    const r = await app.lifecycle.purge();
    assert.ok(r.users >= 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users WHERE id = $1', [a.id]))[0]!.n, 0);
  } finally { clock.advance(-31 * 86400_000); }
});

test('messagerie : les deux partenaires s’écrivent, sans doublon, « Lu », jamais visible par un tiers (Phase 3)', { skip }, async () => {
  const { a, b } = await pair('chat');
  const third = await signup('tiers.chat@example.com', 'Tiers');
  const cid = crypto.randomUUID();
  const s1 = await call('POST', '/api/messages', { clientId: cid, body: '  Bonjour mon cœur  ' }, a.cookie);
  assert.equal(s1.status, 200, JSON.stringify(s1.json));
  assert.deepEqual([s1.json.body, s1.json.mine], ['Bonjour mon cœur', true]);
  // Même identifiant d'appareil renvoyé après une coupure : aucun doublon.
  const again = await call('POST', '/api/messages', { clientId: cid, body: 'Bonjour mon cœur' }, a.cookie);
  assert.equal(again.json.id, s1.json.id);
  const r1 = await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Bonsoir ❤️' }, b.cookie);
  assert.equal(r1.status, 200);

  const fa = await call('POST', '/api/messages/feed', {}, a.cookie);
  assert.deepEqual(fa.json.messages.map((m: any) => [m.body, m.mine]), [['Bonjour mon cœur', true], ['Bonsoir ❤️', false]]);
  assert.equal(fa.json.partnerReadUpTo, 0);
  assert.equal((await call('GET', '/api/messages/unread', undefined, a.cookie)).json.unread, 1);
  // Nouveaux messages seulement, après le dernier vu.
  assert.deepEqual((await call('POST', '/api/messages/feed', { after: s1.json.seq }, a.cookie)).json.messages.map((m: any) => m.body), ['Bonsoir ❤️']);
  // b lit : a voit « Lu » sur son message.
  assert.equal((await call('POST', '/api/messages/read', { upto: r1.json.seq }, b.cookie)).status, 200);
  assert.equal((await call('POST', '/api/messages/feed', {}, a.cookie)).json.partnerReadUpTo, s1.json.seq);
  // Un tiers : ni lecture ni écriture dans ce couple.
  assert.equal((await call('POST', '/api/messages/feed', {}, third.cookie)).json.error, 'no_couple');
  assert.equal((await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'coucou' }, third.cookie)).json.error, 'no_couple');
  assert.equal((await call('POST', '/api/messages', { clientId: 'pas-un-uuid', body: 'x' }, a.cookie)).json.error, 'invalid_clientId');
  assert.equal((await call('POST', '/api/messages/feed', {})).status, 401);
});

test('« Je pense à toi » : reçu par le partenaire, regroupé en cas de touches répétées, « vu » (accueil)', { skip }, async () => {
  const { a, b } = await pair('pulse');
  const p1 = await call('POST', '/api/pulse', { clientId: crypto.randomUUID() }, a.cookie);
  assert.equal(p1.status, 200, JSON.stringify(p1.json));
  assert.equal(p1.json.grouped, false);
  assert.equal((await call('POST', '/api/pulse', { clientId: crypto.randomUUID() }, a.cookie)).json.grouped, true, 'deuxième touche dans les 5 s');
  const sb = await call('GET', '/api/pulse', undefined, b.cookie);
  assert.equal(sb.json.incoming, 1);
  assert.equal((await call('GET', '/api/pulse', undefined, a.cookie)).json.mineSeen, false);
  assert.equal((await call('POST', '/api/pulse/seen', {}, b.cookie)).status, 200);
  assert.equal((await call('GET', '/api/pulse', undefined, b.cookie)).json.incoming, 0);
  assert.equal((await call('GET', '/api/pulse', undefined, a.cookie)).json.mineSeen, true);
  const third = await signup('tiers.pulse@example.com', 'Tiers');
  assert.equal((await call('POST', '/api/pulse', { clientId: crypto.randomUUID() }, third.cookie)).json.error, 'no_couple');
});

test('genre choisi à l’inscription : renvoyé dans /me et pour le partenaire ; valeur inconnue refusée', { skip }, async () => {
  ipN++;
  const bad = await call('POST', '/api/auth/signup', { identifier: 'g.bad@example.com', country: 'GN', displayName: 'X', birthDate: '1994-05-02', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, gender: 'autre' });
  assert.equal(bad.json.error, 'invalid_gender');
  const s = await call('POST', '/api/auth/signup', { identifier: 'g.f@example.com', country: 'SN', displayName: 'Fatou', birthDate: '1994-05-02', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, gender: 'female' });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const r = await fetch(base + '/api/auth/verify', { method: 'POST', headers: { origin: ORIGIN, 'x-guiggol-request': '1', 'content-type': 'application/json', 'cf-connecting-ip': `10.0.${ipN >> 8}.${ipN & 255}` }, body: JSON.stringify({ identifier: 'g.f@example.com', country: 'SN', code: sender.last().code }) });
  const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
  const me = await call('GET', '/api/me', undefined, cookie);
  assert.deepEqual([me.json.gender, me.json.country], ['female', 'SN']);
});

test('message vocal : envoi direct signé, visible du partenaire seulement après vérification, écoute par lien court', { skip }, async () => {
  const { a, b } = await pair('voice');
  const audio = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), crypto.randomBytes(2000)]);
  const sha = crypto.createHash('sha256').update(audio).digest('hex');
  const st = await call('POST', '/api/messages/voice', { clientId: crypto.randomUUID(), mime: 'audio/webm', size: audio.length, sha256: sha, durationMs: 4200 }, a.cookie);
  assert.equal(st.status, 200, JSON.stringify(st.json));
  const id = st.json.message.id as string;
  assert.deepEqual([st.json.message.kind, st.json.message.voice.ready], ['voice', false]);
  // Pas encore vérifié : invisible pour le partenaire, visible pour l'auteur.
  assert.equal((await call('POST', '/api/messages/feed', {}, b.cookie)).json.messages.length, 0);
  assert.equal((await call('POST', '/api/messages/feed', {}, a.cookie)).json.messages.length, 1);
  assert.equal((await call('GET', `/api/messages/${id}/audio`, undefined, b.cookie)).status, 404);
  assert.equal(await upload(st.json.upload, audio), 200);
  const done = await call('POST', `/api/messages/${id}/complete`, {}, a.cookie);
  assert.equal(done.status, 200, JSON.stringify(done.json));
  const fb = await call('POST', '/api/messages/feed', {}, b.cookie);
  assert.deepEqual(fb.json.messages.map((m: any) => [m.kind, m.mine, m.voice.durationMs, m.voice.ready]), [['voice', false, 4200, true]]);
  const listen = await call('GET', `/api/messages/${id}/audio`, undefined, b.cookie);
  assert.equal(listen.status, 302);
  const got = await fetch(base + listen.headers.get('location'));
  assert.equal(got.status, 200);
  assert.ok(Buffer.from(await got.arrayBuffer()).equals(audio));
  const third = await signup('tiers.voice@example.com', 'Tiers');
  assert.equal((await call('GET', `/api/messages/${id}/audio`, undefined, third.cookie)).status, 409);
  assert.equal((await call('POST', '/api/messages/voice', { clientId: crypto.randomUUID(), mime: 'video/mp4', size: 10, sha256: sha, durationMs: 4200 }, a.cookie)).json.error, 'invalid_mime');
});

test('réglages : valeurs par défaut, mise à jour, « Lu » réciproque coupé (Profil › Réglages)', { skip }, async () => {
  const { a, b } = await pair('prefs');
  const s0 = await call('GET', '/api/account/settings', undefined, a.cookie);
  assert.equal(s0.status, 200, JSON.stringify(s0.json));
  assert.deepEqual(s0.json.prefs, { messages: true, reminders: true, news: false, lockPreview: false, readReceipts: true });
  assert.deepEqual(s0.json.providers, []);
  const m = await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Coucou' }, a.cookie);
  await call('POST', '/api/messages/read', { upto: m.json.seq }, b.cookie);
  assert.equal((await call('POST', '/api/messages/feed', {}, a.cookie)).json.partnerReadUpTo, m.json.seq);
  const up = await call('POST', '/api/account/prefs', { readReceipts: false, news: true }, b.cookie);
  assert.deepEqual([up.json.readReceipts, up.json.news, up.json.messages], [false, true, true]);
  assert.equal((await call('POST', '/api/messages/feed', {}, a.cookie)).json.partnerReadUpTo, 0, 'b a coupé : a ne voit plus « Lu »');
  assert.equal((await call('POST', '/api/account/prefs', { news: 'oui' }, a.cookie)).json.error, 'invalid_news');
  assert.equal((await call('GET', '/api/account/settings')).status, 401);
});

test('Cercle conseil : accord des deux, mise en relation acceptée, échange à 4, rappel, coordonnées refusées, signalement, blocage', { skip }, async () => {
  const p1 = await pair('cercle1'), p2 = await pair('cercle2'), p3 = await pair('cercle3');
  const uid = () => crypto.randomUUID();
  // Règle 1 : fermé tant que les deux n'ont pas dit oui.
  assert.equal((await call('POST', '/api/cercle/consent', { on: true }, p1.a.cookie)).json.open, false);
  assert.equal((await call('GET', '/api/cercle/requests', undefined, p1.a.cookie)).json.error, 'cercle_closed');
  const st = await call('POST', '/api/cercle/consent', { on: true }, p1.b.cookie);
  assert.equal(st.json.open, true, JSON.stringify(st.json));
  for (const p of [p2, p3]) for (const u of [p.a, p.b]) await call('POST', '/api/cercle/consent', { on: true }, u.cookie);
  // Demande avec un numéro : refusée.
  assert.equal((await call('POST', '/api/cercle/requests', { theme: 'argent', intro: 'Appelez au +224 620 00 00 00' }, p1.a.cookie)).json.error, 'cercle_no_contact');
  const rq = await call('POST', '/api/cercle/requests', { theme: 'argent', intro: 'Comment gérez-vous le budget à deux ?' }, p1.a.cookie);
  assert.equal(rq.status, 200, JSON.stringify(rq.json));
  // Tableau : la demande est visible de tous (prénoms seulement), y compris de son couple.
  assert.equal((await call('GET', '/api/cercle/requests', undefined, p1.b.cookie)).json.find((r: any) => r.id === rq.json.id).mine, true);
  const seen = (await call('GET', '/api/cercle/requests', undefined, p2.a.cookie)).json.find((r: any) => r.id === rq.json.id);
  assert.deepEqual([seen.names, seen.mine], ['Awa & Moussa', false]);
  assert.equal((await call('POST', `/api/cercle/requests/${rq.json.id}/take`, {}, p1.b.cookie)).json.error, 'not_found', 'pas sa propre demande');
  // p2 prend la demande : l'échange est créé, la demande quitte le tableau ; un 3e couple arrive trop tard.
  const tk = await call('POST', `/api/cercle/requests/${rq.json.id}/take`, {}, p2.b.cookie);
  assert.ok(tk.json.groupId, JSON.stringify(tk.json));
  const g = tk.json.groupId;
  assert.ok(!(await call('GET', '/api/cercle/requests', undefined, p3.a.cookie)).json.some((r: any) => r.id === rq.json.id));
  assert.equal((await call('POST', `/api/cercle/requests/${rq.json.id}/take`, {}, p3.a.cookie)).json.error, 'cercle_taken');
  // 2 accords (auteur + preneur) : pas encore actif ; le 3e accord l'active.
  const f0 = await call('POST', `/api/cercle/groups/${g}/feed`, {}, p1.b.cookie);
  assert.deepEqual([f0.json.active, f0.json.accepts.count, f0.json.accepts.me], [false, 2, false]);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'Bonjour' }, p1.a.cookie)).json.error, 'cercle_pending');
  assert.equal((await call('POST', `/api/cercle/groups/${g}/accept`, {}, p1.b.cookie)).status, 200);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/feed`, {}, p2.a.cookie)).json.active, true);
  // Règle 3 : les quatre lisent tout ; un tiers couple non.
  const m1 = await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'Nous faisons un budget commun chaque mois.' }, p1.a.cookie);
  assert.equal(m1.status, 200, JSON.stringify(m1.json));
  for (const u of [p1.b, p2.a, p2.b]) assert.equal((await call('POST', `/api/cercle/groups/${g}/feed`, {}, u.cookie)).json.messages.length, 1);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/feed`, {}, p3.a.cookie)).json.error, 'not_found');
  // Règle 5 : rappel avant un message au ton de séduction ; coordonnées refusées.
  assert.equal((await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'Tu es belle Awa' }, p2.b.cookie)).json.error, 'cercle_reminder');
  assert.equal((await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'écris-moi sur test@example.com' }, p2.b.cookie)).json.error, 'cercle_no_contact');
  const flagged = await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'Tu es belle Awa', confirm: true }, p2.b.cookie);
  assert.equal(flagged.status, 200);
  const rep = await call('POST', `/api/cercle/messages/${flagged.json.id}/report`, { reason: 'seduction' }, p1.a.cookie);
  assert.deepEqual(rep.json, { duplicate: false, help: false });
  assert.equal((await call('POST', `/api/cercle/messages/${m1.json.id}/report`, { reason: 'other' }, p1.b.cookie)).json.error, 'own_message');
  assert.equal((await call('GET', '/api/cercle', undefined, p2.b.cookie)).json.warned, true);
  // Bloquer : l'échange se ferme, plus d'écriture, plus de demande visible entre eux.
  assert.equal((await call('POST', `/api/cercle/messages/${flagged.json.id}/block`, {}, p1.a.cookie)).status, 200);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/feed`, {}, p2.a.cookie)).json.open, false);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/messages`, { clientId: uid(), body: 'Bonjour' }, p2.a.cookie)).json.error, 'cercle_group_closed');
  const rq2 = await call('POST', '/api/cercle/requests', { theme: 'libre', intro: 'Discussion libre' }, p1.a.cookie);
  assert.ok(!(await call('GET', '/api/cercle/requests', undefined, p2.a.cookie)).json.some((r: any) => r.id === rq2.json.id));
  assert.ok((await call('GET', '/api/cercle/requests', undefined, p3.a.cookie)).json.some((r: any) => r.id === rq2.json.id));
  // Archiver puis supprimer l'échange fermé : il disparaît de la liste, puis de la base quand les deux couples l'ont supprimé.
  assert.equal((await call('POST', `/api/cercle/groups/${g}/archive`, { on: true }, p1.a.cookie)).status, 200);
  assert.equal((await call('GET', '/api/cercle/mine', undefined, p1.b.cookie)).json.groups.find((x: any) => x.id === g).archived, true);
  assert.equal((await call('POST', `/api/cercle/groups/${g}/delete`, {}, p2.a.cookie)).status, 200);
  assert.ok(!(await call('GET', '/api/cercle/mine', undefined, p2.b.cookie)).json.groups.some((x: any) => x.id === g));
  assert.equal((await call('POST', `/api/cercle/groups/${g}/delete`, {}, p1.a.cookie)).status, 200);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM cercle_groups WHERE id = $1', [g]))[0]!.n, 1, 'gardé : signalement en cours');
  // Retrait d'un partenaire : le Cercle se ferme pour le couple, sa demande aussi.
  assert.equal((await call('POST', '/api/cercle/consent', { on: false }, p1.b.cookie)).json.open, false);
  assert.ok(!(await call('GET', '/api/cercle/requests', undefined, p3.a.cookie)).json.some((r: any) => r.id === rq2.json.id));
});

test('messages : suppression par l’auteur, archive, effacement de l’historique visible des deux ; Cercle : archiver, supprimer', { skip }, async () => {
  const { a, b } = await pair('archive');
  const send = async (u: { cookie: string }, body: string) => (await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body }, u.cookie)).json;
  const m1 = await send(a, 'Premier'), m2 = await send(b, 'Deuxième');
  assert.equal((await call('POST', `/api/messages/${m2.id}/delete`, {}, a.cookie)).json.error, 'not_found', 'pas le message du partenaire');
  assert.equal((await call('POST', `/api/messages/${m1.id}/delete`, {}, a.cookie)).status, 200);
  const fb = await call('POST', '/api/messages/feed', {}, b.cookie);
  assert.deepEqual(fb.json.messages.map((m: any) => m.body), ['Deuxième']);
  assert.ok(fb.json.deleted.includes(m1.id));
  const ar = await call('GET', '/api/messages/archive', undefined, a.cookie);
  assert.deepEqual(ar.json.messages.map((m: any) => [m.from, m.text]), [['Moussa', 'Deuxième']]);
  assert.equal((await call('POST', '/api/messages/clear', { olderThanDays: 7 }, a.cookie)).json.error, 'invalid_olderThanDays');
  assert.equal((await call('POST', '/api/messages/clear', { olderThanDays: 30 }, a.cookie)).json.removed, 0);
  await send(a, 'Message de Awa');
  assert.equal((await call('POST', '/api/messages/clear', { olderThanDays: 0 }, b.cookie)).json.removed, 1, 'seulement ses propres messages');
  const fa = await call('POST', '/api/messages/feed', {}, a.cookie);
  assert.deepEqual(fa.json.messages.map((m: any) => m.body), ['Message de Awa']);
  assert.equal(fa.json.cleared.by, 'Moussa');
});

test('avatar : choisi à l’inscription, modifiable, visible du partenaire ; valeur inconnue refusée', { skip }, async () => {
  const { a, b } = await pair('avatar');
  assert.equal((await call('GET', '/api/me', undefined, a.cookie)).json.avatar, null);
  assert.equal((await call('POST', '/api/account/look', { avatar: 'leo' }, a.cookie)).status, 200);
  assert.equal((await call('GET', '/api/me', undefined, b.cookie)).json.couple.partner.avatar, 'leo');
  assert.equal((await call('POST', '/api/account/look', { avatar: 'licorne' }, a.cookie)).json.error, 'invalid_avatar');
  await call('POST', '/api/account/look', { gender: 'male' }, a.cookie);
  assert.equal((await call('POST', '/api/account/look', { avatar: 'face-07' }, a.cookie)).status, 200);
  assert.equal((await call('POST', '/api/account/look', { avatar: 'face-08' }, a.cookie)).json.error, 'invalid_avatar', 'visage de femme refusé pour un homme');
  assert.equal((await call('POST', '/api/account/look', { gender: 'female' }, a.cookie)).json.error, 'invalid_avatar', 'changer de genre avec un visage d’homme');
  assert.equal((await call('POST', '/api/account/look', { avatar: 'face-51' }, a.cookie)).json.error, 'invalid_avatar');
  assert.equal((await call('POST', '/api/account/look', { avatar: null, gender: 'female' }, a.cookie)).status, 200);
  assert.equal((await call('POST', '/api/auth/signup', { identifier: 'avatar.bad@example.com', country: 'GN', displayName: 'Lina', birthDate: '1995-03-25', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, gender: 'female', avatar: 'face-01' })).json.error, 'invalid_avatar');
  const me = (await call('GET', '/api/me', undefined, a.cookie)).json;
  assert.deepEqual([me.avatar, me.gender], [null, 'female']);
  const s = await call('POST', '/api/auth/signup', { identifier: 'avatar.signup@example.com', country: 'GN', displayName: 'Lina', birthDate: '1995-03-25', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, avatar: 'aries' });
  assert.equal(s.status, 200, JSON.stringify(s.json));
});

test('notifications : abonnement, envoi au partenaire selon ses réglages, contenu masqué par défaut, abonnement expiré retiré', { skip }, async () => {
  const { a, b } = await pair('push');
  assert.equal((await call('GET', '/api/push/key', undefined, a.cookie)).json.publicKey, 'BKEYtest');
  const sub = (e: string) => ({ endpoint: `https://push.example.com/${e}`, p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) });
  assert.equal((await call('POST', '/api/push/subscribe', sub('b1'), b.cookie)).status, 200);
  assert.equal((await call('POST', '/api/push/subscribe', sub('gone'), b.cookie)).status, 200);
  assert.equal((await call('POST', '/api/push/subscribe', { ...sub('x'), endpoint: 'http://insecure' }, b.cookie)).json.error, 'invalid_endpoint');
  pushed.length = 0;
  await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Secret du soir' }, a.cookie);
  await new Promise(r => setTimeout(r, 300));
  const m = pushed.filter(p => p.endpoint.endsWith('/b1'));
  assert.equal(m.length, 1);
  assert.deepEqual([m[0]!.title, m[0]!.body, m[0]!.url], ['GUIGGOL', 'Nouveau message de Awa', '/messages'], 'contenu masqué par défaut');
  assert.equal((m[0] as any).badge, 1, 'chiffre de l’icône = messages non lus');
  // L'abonnement expiré a été retiré : un 2e envoi ne le touche plus.
  pushed.length = 0;
  await call('POST', '/api/account/prefs', { lockPreview: true }, b.cookie);
  await call('POST', '/api/pulse', { clientId: crypto.randomUUID() }, a.cookie);
  await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Bonne nuit' }, a.cookie);
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(pushed.map(p => [p.endpoint.split('/').pop(), p.body]), [['b1', 'Awa pense à toi 💛'], ['b1', 'Bonne nuit']]);
  // Nouveaux messages coupés : plus rien.
  pushed.length = 0;
  await call('POST', '/api/account/prefs', { messages: false }, b.cookie);
  await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Encore' }, a.cookie);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(pushed.length, 0);
  assert.equal((await call('POST', '/api/push/unsubscribe', { endpoint: sub('b1').endpoint }, b.cookie)).status, 200);
});

test('D-087 : appli native — jeton Firebase enregistré, notifications envoyées à l’appareil, désabonnement', { skip }, async () => {
  const { a, b } = await pair('native');
  const token = 'cXy_Z1' + 'a'.repeat(60) + ':APA91b' + 'Q'.repeat(80);
  assert.equal((await call('POST', '/api/push/native', { token, platform: 'android' }, b.cookie)).status, 200);
  assert.equal((await call('POST', '/api/push/native', { token, platform: 'android' }, b.cookie)).status, 200, 'même appareil : pas de doublon');
  assert.equal((await call('POST', '/api/push/native', { token: 'court', platform: 'android' }, b.cookie)).json.error, 'invalid_token');
  assert.equal((await call('POST', '/api/push/native', { token, platform: 'windows' }, b.cookie)).status, 400);
  assert.equal((await call('POST', '/api/push/native', { token, platform: 'ios' })).status, 401);
  pushed.length = 0;
  await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Depuis le téléphone' }, a.cookie);
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(pushed.map(p => p.endpoint), [`fcm:${token}`]);
  assert.equal((await call('POST', '/api/push/unsubscribe', { endpoint: `fcm:${token}` }, b.cookie)).status, 200);
  pushed.length = 0;
  await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body: 'Encore' }, a.cookie);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(pushed.length, 0);
});

test('vie à deux : ensemble depuis, dates et rappels, question du jour dévoilée à deux, projets, humeur', { skip }, async () => {
  const { a, b } = await pair('together');
  // Humeur jointe à « Je pense à toi ».
  pushed.length = 0;
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/tg-b', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, b.cookie);
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/tg-a', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, a.cookie);
  assert.equal((await call('POST', '/api/pulse', { clientId: crypto.randomUUID(), mood: 'birthday' }, b.cookie)).status, 200);
  await call('POST', '/api/pulse', { clientId: crypto.randomUUID(), mood: 'miss' }, a.cookie);
  assert.equal((await call('GET', '/api/pulse', undefined, b.cookie)).json.incomingMood, 'miss');
  await new Promise(r => setTimeout(r, 200));
  assert.ok(pushed.some(p => p.endpoint.endsWith('tg-b') && p.body === 'Awa pense à toi 💛 · Tu me manques'));
  // Dates.
  const today = clock.now().toISOString().slice(0, 10);
  const inSeven = new Date(clock.now().getTime() + 7 * 86400_000).toISOString().slice(0, 10);
  assert.equal((await call('POST', '/api/together/dates', { kind: 'together', day: '2099-01-01' }, a.cookie)).json.error, 'invalid_day');
  const ov = await call('POST', '/api/together/dates', { kind: 'together', day: `2020${today.slice(4)}` }, a.cookie);
  assert.equal(ov.json.together.day, `2020${today.slice(4)}`);
  await call('POST', '/api/together/dates', { kind: 'custom', label: 'Visite chez maman', day: inSeven, yearly: false }, b.cookie);
  const up = (await call('GET', '/api/together', undefined, a.cookie)).json.upcoming;
  assert.equal(up[0].kind, 'together'); assert.equal(up[0].daysLeft, 0); assert.equal(up[0].years, Number(today.slice(0, 4)) - 2020);
  assert.ok(up.some((x: any) => x.kind === 'birthday' && x.mine) && up.some((x: any) => x.label === 'Visite chez maman' && x.daysLeft === 7));
  // Rappels : une seule fois par occurrence.
  pushed.length = 0;
  const saved = clock.now(); clock.t = new Date(`${today}T09:00:00Z`);
  await app.together.sendReminders(); await app.together.sendReminders();
  await new Promise(r => setTimeout(r, 300));
  const mineB = pushed.filter(p => p.endpoint.endsWith('tg-b')).map(p => p.body);
  assert.ok(mineB.includes(`Joyeux anniversaire de couple 💞 : ${Number(today.slice(0, 4)) - 2020} an(s) ensemble`), JSON.stringify(mineB));
  assert.ok(mineB.includes('Visite chez maman dans 7 jours'));
  assert.equal(mineB.filter(x => x.startsWith('Joyeux anniversaire de couple')).length, 1);
  clock.t = saved;
  // Question du jour : la réponse du partenaire reste cachée tant qu'on n'a pas répondu.
  await call('POST', '/api/daily', { body: 'Ton sourire le matin' }, a.cookie);
  const qb = (await call('GET', '/api/daily', undefined, b.cookie)).json;
  assert.deepEqual([qb.partner.answered, qb.partner.body, qb.mine], [true, null, null]);
  const qb2 = (await call('POST', '/api/daily', { body: 'Tes messages du midi' }, b.cookie)).json;
  assert.deepEqual([qb2.mine, qb2.partner.body], ['Tes messages du midi', 'Ton sourire le matin']);
  // Projets.
  const p1 = (await call('POST', '/api/projects', { text: 'Week-end à Dubréka' }, a.cookie)).json[0];
  const t1 = (await call('POST', `/api/projects/${p1.id}/toggle`, {}, b.cookie)).json[0];
  assert.deepEqual([t1.done, t1.doneByMe, t1.mine], [true, true, false]);
  assert.equal((await call('POST', `/api/projects/${p1.id}/delete`, {}, b.cookie)).json.length, 0);
});

test('cartes souvenir : modèle + message envoyés au partenaire, notification, suppression de ses propres cartes', { skip }, async () => {
  const { a, b } = await pair('cards');
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/cards-b', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, b.cookie);
  pushed.length = 0;
  assert.equal((await call('POST', '/api/cards', { clientId: crypto.randomUUID(), template: 51, message: 'x' }, a.cookie)).json.error, 'invalid_template');
  const cid = crypto.randomUUID();
  const c1 = await call('POST', '/api/cards', { clientId: cid, template: 12, message: 'Merci pour cette belle journée' }, a.cookie);
  assert.equal((await call('POST', '/api/cards', { clientId: cid, template: 12, message: 'Merci pour cette belle journée' }, a.cookie)).json.id, c1.json.id, 'idempotent');
  await new Promise(r => setTimeout(r, 200));
  assert.equal(pushed.filter(p => p.endpoint.endsWith('cards-b')).length, 1);
  const lb = (await call('GET', '/api/cards', undefined, b.cookie)).json;
  assert.deepEqual([lb.length, lb[0].template, lb[0].from, lb[0].mine, lb[0].unseen], [1, 12, 'Awa', false, true]);
  assert.equal((await call('GET', '/api/cards', undefined, b.cookie)).json[0].unseen, false);
  assert.equal((await call('POST', `/api/cards/${c1.json.id}/delete`, {}, b.cookie)).json.error, 'not_found', 'pas la carte du partenaire');
  assert.equal((await call('POST', `/api/cards/${c1.json.id}/delete`, {}, a.cookie)).status, 200);
});

test('essai : un seul essai de 10 jours pour le couple, compté depuis le plus ancien compte, même fin pour les deux', { skip }, async () => {
  const { a, b } = await pair('trial');
  const ta = (await call('GET', '/api/me', undefined, a.cookie)).json.trial, tb = (await call('GET', '/api/me', undefined, b.cookie)).json.trial;
  assert.equal(ta.endsAt, tb.endsAt);
  assert.equal(ta.days, 10);
  assert.equal(Date.parse(ta.endsAt) - Date.parse(ta.startedAt), 10 * 86400_000);
  assert.ok(Math.abs(Date.parse(ta.serverNow) - clock.now().getTime()) < 5000);
});

test('tâches : créer, prioriser, assigner, suivre, rappel à l’échéance une seule fois', { skip }, async () => {
  const { a, b } = await pair('tasks');
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/tasks-b', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, b.cookie);
  pushed.length = 0;
  const due = new Date(clock.now().getTime() + 30 * 60_000).toISOString();
  const l1 = (await call('POST', '/api/tasks', { title: 'Payer la facture d’électricité', priority: 'high', assign: 'partner', dueAt: due, remindMinutes: 60 }, a.cookie)).json;
  await call('POST', '/api/tasks', { title: 'Acheter du pain', priority: 'low' }, a.cookie);
  assert.deepEqual(l1.map((t: any) => [t.title, t.assign]), [['Payer la facture d’électricité', 'partner']]);
  const lb = (await call('GET', '/api/tasks', undefined, b.cookie)).json;
  assert.deepEqual(lb.map((t: any) => [t.priority, t.assign]), [['high', 'me'], ['low', 'both']], 'triées par priorité, vues du partenaire');
  assert.equal((await call('POST', '/api/tasks', { title: 'x', remindMinutes: 5 }, a.cookie)).json.error, 'invalid_remindMinutes');
  await new Promise(r => setTimeout(r, 200));
  assert.ok(pushed.some(p => p.endpoint.endsWith('tasks-b') && p.body.startsWith('Awa vous a confié une tâche')));
  // Rappel : échéance dans 30 min, rappel 60 min avant → dû maintenant ; une seule fois.
  pushed.length = 0;
  await app.tasks.sendReminders(); await app.tasks.sendReminders();
  await new Promise(r => setTimeout(r, 200));
  const rem = pushed.filter(p => p.endpoint.endsWith('tasks-b'));
  assert.equal(rem.length, 1); assert.equal(rem[0]!.body, '⏰ À faire maintenant : Payer la facture d’électricité'); assert.equal((rem[0] as any).sticky, true);
  const id = lb[0].id;
  assert.equal((await call('POST', `/api/tasks/${id}`, { status: 'doing' }, b.cookie)).json[0].status, 'doing');
  const done = (await call('POST', `/api/tasks/${id}`, { status: 'done' }, b.cookie)).json;
  assert.equal(done.find((t: any) => t.id === id).status, 'done');
  assert.equal((await call('POST', `/api/tasks/${id}/delete`, {}, a.cookie)).json.length, 1);
});

test('suppression par période ou sélection : les siens tout de suite, ceux du partenaire avec son accord et notification', { skip }, async () => {
  const { a, b } = await pair('delbatch');
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/del-b', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, b.cookie);
  await call('POST', '/api/push/subscribe', { endpoint: 'https://push.example.com/del-a', p256dh: 'B'.repeat(40), auth: 'a'.repeat(16) }, a.cookie);
  const send = async (u: { cookie: string }, body: string) => (await call('POST', '/api/messages', { clientId: crypto.randomUUID(), body }, u.cookie)).json;
  const a1 = await send(a, 'A1'); await send(b, 'B1'); await send(b, 'B2'); await send(a, 'A2');
  // Sélection : un des miens (supprimé) + un du partenaire (demande).
  pushed.length = 0;
  const b1 = (await call('POST', '/api/messages/feed', {}, a.cookie)).json.messages.find((m: any) => m.body === 'B1');
  const r1 = (await call('POST', '/api/messages/delete', { scope: 'ids', ids: [a1.id, b1.id], partner: true }, a.cookie)).json;
  assert.deepEqual(r1, { removed: 1, requested: 1 });
  await new Promise(r => setTimeout(r, 200));
  assert.ok(pushed.some(p => p.endpoint.endsWith('del-b') && p.body === 'Awa demande votre accord pour supprimer 1 de vos messages'));
  const fb = (await call('POST', '/api/messages/feed', {}, b.cookie)).json;
  assert.deepEqual(fb.messages.map((m: any) => m.body), ['B1', 'B2', 'A2']);
  const req = fb.deleteRequests[0]; assert.deepEqual([req.forMe, req.count, req.name], [true, 1, 'Awa']);
  assert.equal((await call('POST', `/api/messages/delete-requests/${req.id}`, { accept: true }, a.cookie)).json.error, 'not_found', 'seul le partenaire décide');
  pushed.length = 0;
  assert.equal((await call('POST', `/api/messages/delete-requests/${req.id}`, { accept: true }, b.cookie)).json.removed, 1);
  await new Promise(r => setTimeout(r, 200));
  assert.ok(pushed.some(p => p.endpoint.endsWith('del-a') && p.body.startsWith('Moussa a accepté')));
  assert.deepEqual((await call('POST', '/api/messages/feed', {}, a.cookie)).json.messages.map((m: any) => m.body), ['B2', 'A2']);
  // Tout, pour les deux : refus du partenaire → ses messages restent.
  const r2 = (await call('POST', '/api/messages/delete', { scope: 'all', partner: true }, a.cookie)).json;
  assert.deepEqual(r2, { removed: 1, requested: 1 });
  const req2 = (await call('POST', '/api/messages/feed', {}, b.cookie)).json.deleteRequests[0];
  await call('POST', `/api/messages/delete-requests/${req2.id}`, { accept: false }, b.cookie);
  assert.deepEqual((await call('POST', '/api/messages/feed', {}, a.cookie)).json.messages.map((m: any) => m.body), ['B2']);
  assert.equal((await call('POST', '/api/messages/delete', { scope: 'day', since: '2001-01-01T00:00:00Z' }, a.cookie)).json.error, 'invalid_since');
  // Avis de suppression : le partenaire voit l'avis (un par suppression de l'autre), répond Ok ou Non, il disparaît.
  const ev = (await call('POST', '/api/messages/feed', {}, b.cookie)).json.deleteEvents;
  assert.ok(ev.length >= 2 && ev.every((e: any) => e.name === 'Awa'));
  assert.equal((await call('POST', `/api/messages/delete-events/${ev[0].id}`, { ok: true }, a.cookie)).json.error, 'not_found', 'pas son propre avis');
  for (const e of ev) await call('POST', `/api/messages/delete-events/${e.id}`, { ok: e === ev[0] }, b.cookie);
  assert.equal((await call('POST', '/api/messages/feed', {}, b.cookie)).json.deleteEvents.length, 0);
});
