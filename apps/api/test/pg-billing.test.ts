// Paiements (D-089) de bout en bout sur une vraie base et un vrai serveur HTTP (NestJS ou node:http).
// Lancé par db/run-api-tests.sh ; ignoré si PG_TEST_URL est absent. Aucun appel vers Paddle ni Google.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Pool } from '../src/infra/pg.ts';
import { compose, type App } from '../src/compose.ts';
import { createNestApp } from '../src/nest/main.ts';
import { CapturingSender, TestClock } from '../src/app/memory.ts';
import { createHandler } from '../src/http/server.ts';
import { LocalStore } from '../src/infra/storage.ts';
import type { PlaySubscription, PlayVerifier } from '../src/infra/google-play.ts';

const URL_ = process.env.PG_TEST_URL;
const skip = !URL_ && 'PG_TEST_URL absent (lancer db/run-api-tests.sh)';
const ORIGIN = 'https://app.guiggol.com', SECRET = 'b'.repeat(40), HOOK = 'pdl_ntfset_secret_de_test';
const IMPL = process.env.API_IMPL === 'http' ? 'http' : 'nest';
const DAY = 86_400_000;
let app: App, db: Pool, base: string, closeServer: () => Promise<void>;
const sender = new CapturingSender();
const clock = new TestClock(new Date());
const mails: { to: string; subject: string }[] = [];
const play = { next: null as PlaySubscription | null, acked: [] as string[] };
const verifier: PlayVerifier = { get: async () => play.next, acknowledge: async (_p, t) => { play.acked.push(t); } };

before(async () => {
  if (skip) return;
  const env = { NODE_ENV: 'production', DATABASE_URL: URL_!, APP_ORIGIN: ORIGIN, CODE_SECRET: SECRET, IDV_FINGERPRINT_SECRET: SECRET, OAUTH_STATE_SECRET: SECRET,
    PADDLE_ENV: 'sandbox', PADDLE_CLIENT_TOKEN: 'test_clienttoken', PADDLE_PRICE_ID: 'pri_test_pro', PADDLE_WEBHOOK_SECRET: HOOK, BILLING_ADMIN_EMAILS: 'admin.pay@example.com' };
  app = await compose(env, { sender, clock, play: verifier, mail: async (to, subject) => { mails.push({ to, subject }); }, store: new LocalStore({ dir: path.join(os.tmpdir(), `gbill-${process.pid}`), secret: SECRET }) });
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
after(async () => { if (skip) return; await closeServer(); await db.end(); });

async function call(method: string, p: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { origin: ORIGIN, 'x-guiggol-request': '1' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const r = await fetch(base + p, { method, headers, body: body === undefined ? null : JSON.stringify(body) });
  return { status: r.status, json: await r.json() as Record<string, any>, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
async function signup(identifier: string, name: string) {
  assert.equal((await call('POST', '/api/auth/signup', { identifier, country: 'GN', displayName: name, birthDate: '1994-04-02', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true })).status, 200);
  const v = await call('POST', '/api/auth/verify', { identifier, country: 'GN', code: sender.last().code });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return { cookie: v.cookie!, id: v.json.userId as string };
}
function hook(body: object, opts: { secret?: string; ts?: number } = {}) {
  const raw = JSON.stringify(body), ts = opts.ts ?? Math.floor(clock.now().getTime() / 1000);
  const h1 = crypto.createHmac('sha256', opts.secret ?? HOOK).update(`${ts}:${raw}`).digest('hex');
  return fetch(base + '/api/billing/paddle/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'paddle-signature': `ts=${ts};h1=${h1}` }, body: raw })
    .then(async r => ({ status: r.status, json: await r.json() as Record<string, any> }));
}

const tag = `${IMPL}${process.pid}`;
let A: { cookie: string; id: string }, B: { cookie: string; id: string }, ADMIN: { cookie: string; id: string }, coupleId: string;

test('état de départ : essai, trois moyens de paiement, prix en dollars seulement', { skip }, async () => {
  A = await signup(`awa.pay.${tag}@example.com`, 'Awa');
  B = await signup(`moussa.pay.${tag}@example.com`, 'Moussa');
  ADMIN = await signup('admin.pay@example.com', 'Equipe');
  coupleId = (await call('POST', '/api/couple', {}, A.cookie)).json.coupleId;
  const token = String((await call('POST', '/api/couple/invitations', {}, A.cookie)).json.link).split('#')[1]!;
  assert.equal((await call('POST', '/api/couple/join', { token }, B.cookie)).status, 200);

  const s = await call('GET', '/api/billing', undefined, A.cookie);
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.deepEqual([s.json.plan, s.json.priceUsd, s.json.currency, s.json.admin], ['trial', 4.99, 'USD', false]);
  assert.equal(s.json.methods.orangeMoney.number, '+224629303822');
  assert.deepEqual(s.json.methods.card, { env: 'sandbox', clientToken: 'test_clienttoken', priceId: 'pri_test_pro' });
  assert.equal(s.json.methods.googlePlay.productId, 'guiggol_pro');
  assert.doesNotMatch(JSON.stringify(s.json), /GNF/);
});

test('Orange Money : déclaration, une seule en attente, validation avec tolérance de 2 %, rappel J-3', { skip }, async () => {
  const solo = await call('POST', '/api/billing/orange-money', { amount: 43000, transactionRef: 'X1234', senderPhone: '+224629000001', months: 1 }, ADMIN.cookie);
  assert.deepEqual([solo.status, solo.json.error], [409, 'no_couple']);
  const bad = await call('POST', '/api/billing/orange-money', { amount: 43000, transactionRef: 'X1234', senderPhone: '0629000001', months: 1 }, A.cookie);
  assert.deepEqual([bad.status, bad.json.error], [400, 'invalid_senderPhone']);

  const ref = `MP${tag}.A1`.slice(0, 30);
  const d = await call('POST', '/api/billing/orange-money', { amount: 43000, transactionRef: ref, senderPhone: '+224629000001', months: 1 }, A.cookie);
  assert.equal(d.status, 200, JSON.stringify(d.json));
  const twice = await call('POST', '/api/billing/orange-money', { amount: 43000, transactionRef: `${ref}B`, senderPhone: '+224629000001', months: 1 }, B.cookie);
  assert.deepEqual([twice.status, twice.json.error], [409, 'payment_pending']);
  assert.equal((await call('GET', '/api/billing', undefined, B.cookie)).json.pending.transactionRef, ref);

  assert.equal((await call('GET', '/api/admin/payments/pending', undefined, A.cookie)).status, 403);
  const list = await call('GET', '/api/admin/payments/pending', undefined, ADMIN.cookie);
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const item = (list.json as unknown as any[]).find(x => x.id === d.json.id);
  assert.deepEqual([item.amountDeclared, item.userName, item.months], [43000, 'Awa', 1]);

  const own = await call('POST', `/api/admin/payments/${d.json.id}/decide`, { approve: true, rate: 8650 }, A.cookie);
  assert.equal(own.status, 403);
  const low = await call('POST', `/api/admin/payments/${d.json.id}/decide`, { approve: true, rate: 8800 }, ADMIN.cookie); // attendu 43 912, minimum 43 034
  assert.deepEqual([low.status, low.json.error], [409, 'amount_too_low']);
  const ok = await call('POST', `/api/admin/payments/${d.json.id}/decide`, { approve: true, rate: 8650 }, ADMIN.cookie); // attendu 43 164, minimum 42 301
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal((await call('POST', `/api/admin/payments/${d.json.id}/decide`, { approve: true, rate: 8650 }, ADMIN.cookie)).json.error, 'already_decided');

  for (const u of [A, B]) {
    const s = (await call('GET', '/api/billing', undefined, u.cookie)).json;
    assert.deepEqual([s.plan, s.source, s.autoRenew, s.pending], ['pro', 'orange_money', false, null]);
  }
  assert.ok(mails.some(m => m.to.startsWith('awa.pay') && /validé/.test(m.subject)) && mails.some(m => m.to.startsWith('moussa.pay')));

  const reused = await call('POST', '/api/billing/orange-money', { amount: 43000, transactionRef: ref.toLowerCase(), senderPhone: '+224629000001', months: 1 }, B.cookie);
  assert.deepEqual([reused.status, reused.json.error], [409, 'transaction_used']);

  // Payer d'avance : refus avec motif, puis 2 mois validés, ajoutés à la fin en cours.
  const r2 = await call('POST', '/api/billing/orange-money', { amount: 1000, transactionRef: `${ref}R`, senderPhone: '+224629000001', months: 1 }, B.cookie);
  assert.equal((await call('POST', `/api/admin/payments/${r2.json.id}/decide`, { approve: false }, ADMIN.cookie)).json.error, 'invalid_reason');
  assert.equal((await call('POST', `/api/admin/payments/${r2.json.id}/decide`, { approve: false, reason: 'Montant reçu : 1 000, incomplet' }, ADMIN.cookie)).status, 200);
  assert.equal((await call('GET', '/api/billing', undefined, B.cookie)).json.rejected.reason, 'Montant reçu : 1 000, incomplet');
  const end1 = new Date((await call('GET', '/api/billing', undefined, A.cookie)).json.endsAt);
  const r3 = await call('POST', '/api/billing/orange-money', { amount: 86400, transactionRef: `${ref}C`, senderPhone: '+224629000001', months: 2 }, B.cookie);
  assert.equal((await call('POST', `/api/admin/payments/${r3.json.id}/decide`, { approve: true, rate: 8650 }, ADMIN.cookie)).status, 200);
  const end2 = new Date((await call('GET', '/api/billing', undefined, A.cookie)).json.endsAt);
  assert.ok(end2.getTime() - end1.getTime() >= 59 * DAY && end2.getTime() - end1.getTime() <= 62 * DAY);
  await assert.rejects(db.query("UPDATE manual_payments SET amount_declared = 1 WHERE id = $1", [r3.json.id]), (e: any) => e.sqlState === '23514');

  // Rappel 3 jours avant la fin (Orange Money ne se renouvelle pas tout seul), une seule fois par personne.
  const saved = clock.t;
  clock.t = new Date(end2.getTime() - 2 * DAY);
  const sent = await app.billing.sendReminders();
  assert.ok(sent >= 2);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM billing_reminders WHERE kind = 'period_end' AND user_id IN ($1, $2)", [A.id, B.id]))[0]!.n, 2);
  await app.billing.sendReminders();
  assert.equal((await db.query("SELECT count(*)::int AS n FROM billing_reminders WHERE kind = 'period_end' AND user_id IN ($1, $2)", [A.id, B.id]))[0]!.n, 2);
  clock.t = saved;
});

test('Paddle (carte) : signature vérifiée, évènement traité une fois, résiliation programmée', { skip }, async () => {
  const co = await call('POST', '/api/billing/card/checkout', {}, A.cookie);
  assert.deepEqual(co.json.customData, { userId: A.id, coupleId });
  const ends = new Date(clock.now().getTime() + 30 * DAY).toISOString();
  const ev = (id: string, type: string, extra: object = {}) => ({ event_id: id, event_type: type, occurred_at: clock.now().toISOString(),
    data: { id: `sub_${tag}`, status: 'active', custom_data: co.json.customData, current_billing_period: { starts_at: clock.now().toISOString(), ends_at: ends }, items: [{ price: { id: 'pri_test_pro' } }], scheduled_change: null, ...extra } });

  assert.equal((await hook(ev(`evt_${tag}_0`, 'subscription.created'), { secret: 'mauvais' })).status, 401);
  assert.equal((await hook(ev(`evt_${tag}_0`, 'subscription.created'), { ts: Math.floor(clock.now().getTime() / 1000) - 3600 })).status, 401);
  const csrf = await fetch(base + '/api/billing/orange-money', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(csrf.status, 403); // l'exception ne vaut que pour la notification signée

  const r = await hook(ev(`evt_${tag}_1`, 'subscription.created'));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  let s = (await call('GET', '/api/billing', undefined, B.cookie)).json;
  assert.deepEqual([s.plan, s.source, s.autoRenew, s.endsAt], ['pro', 'paddle', true, ends]);
  assert.equal((await hook(ev(`evt_${tag}_1`, 'subscription.created'))).json.duplicate, true);

  await hook(ev(`evt_${tag}_2`, 'subscription.updated', { scheduled_change: { action: 'cancel', effective_at: ends } }));
  s = (await call('GET', '/api/billing', undefined, A.cookie)).json;
  assert.deepEqual([s.plan, s.autoRenew], ['pro', false]);
  const other = await hook({ ...ev(`evt_${tag}_3`, 'subscription.updated'), data: { ...ev('x', 'y').data, items: [{ price: { id: 'pri_autre' } }] } });
  assert.equal(other.json.ignored, true);
});

test('Google Play : achat vérifié auprès de Google, accusé de réception, compte vérifié', { skip }, async () => {
  const s0 = (await call('GET', '/api/billing', undefined, A.cookie)).json;
  const token = `gp-token-${tag}-`.padEnd(120, 'x');
  play.next = { state: 'active', productId: 'guiggol_pro', expiresAt: new Date(clock.now().getTime() + 31 * DAY), autoRenew: true, acknowledged: false, accountId: 'quelqu-un-d-autre', linkedToken: null, test: true };
  assert.equal((await call('POST', '/api/billing/google-play/verify', { purchaseToken: token, productId: 'guiggol_pro' }, A.cookie)).status, 403);
  play.next = { ...play.next, accountId: s0.methods.googlePlay.accountId };
  assert.equal((await call('POST', '/api/billing/google-play/verify', { purchaseToken: token, productId: 'autre' }, A.cookie)).json.error, 'invalid_productId');
  const ok = await call('POST', '/api/billing/google-play/verify', { purchaseToken: token, productId: 'guiggol_pro' }, A.cookie);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual(play.acked, [token]);
  const s = (await call('GET', '/api/billing', undefined, B.cookie)).json;
  assert.deepEqual([s.plan, s.source, s.autoRenew], ['pro', 'google_play', true]);
  play.next = { ...play.next, state: 'expired', expiresAt: new Date(clock.now().getTime() - DAY) };
  assert.equal((await call('POST', '/api/billing/google-play/verify', { purchaseToken: token, productId: 'guiggol_pro' }, A.cookie)).json.error, 'purchase_inactive');
});

test('rappel de fin d’essai 3 jours avant, une seule fois', { skip }, async () => {
  const D = await signup(`solo.pay.${tag}@example.com`, 'Solo');
  await db.query("UPDATE users SET created_at = $2 WHERE id = $1", [D.id, new Date(clock.now().getTime() - 8 * DAY)]);
  await app.billing.sendReminders();
  await app.billing.sendReminders();
  assert.equal((await db.query("SELECT count(*)::int AS n FROM billing_reminders WHERE kind = 'trial_end' AND user_id = $1", [D.id]))[0]!.n, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM billing_reminders WHERE kind = 'trial_end' AND user_id IN ($1, $2)", [A.id, B.id]))[0]!.n, 0); // Pro en cours : pas de rappel d'essai
});
