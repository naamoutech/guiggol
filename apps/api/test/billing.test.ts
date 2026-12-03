// Briques des paiements (D-089), sans base : signature Paddle, lecture des évènements, état Google Play, textes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyPaddleSignature, parsePaddleEvent } from '../src/core/paddle.ts';
import { parsePlaySubscription, playAccountId } from '../src/infra/google-play.ts';
import { billingMessage } from '../src/app/billing.service.ts';
import { billingConfigFromEnv } from '../src/compose.ts';

const now = new Date('2026-12-03T10:00:00Z'), ts = Math.floor(now.getTime() / 1000);
const sign = (raw: string, secret = 'sec', t = ts) => `ts=${t};h1=${crypto.createHmac('sha256', secret).update(`${t}:${raw}`).digest('hex')}`;

test('Paddle : signature HMAC sur le corps brut, au caractère près, et pas d’évènement ancien', () => {
  const raw = '{"event_id":"evt_1","event_type":"subscription.created"}';
  assert.equal(verifyPaddleSignature(sign(raw), raw, 'sec', now), true);
  assert.equal(verifyPaddleSignature(sign(raw), raw + ' ', 'sec', now), false);
  assert.equal(verifyPaddleSignature(sign(raw, 'autre'), raw, 'sec', now), false);
  assert.equal(verifyPaddleSignature(sign(raw, 'sec', ts - 3600), raw, 'sec', now), false);
  assert.equal(verifyPaddleSignature(`${sign(raw, 'ancienne')};h1=${sign(raw).split('h1=')[1]}`, raw, 'sec', now), true); // rotation de clé
  assert.equal(verifyPaddleSignature(undefined, raw, 'sec', now), false);
  assert.equal(verifyPaddleSignature('ts=abc;h1=zz', raw, 'sec', now), false);
});

test('Paddle : seuls les évènements d’abonnement sont lus ; données du client contrôlées', () => {
  const ev = parsePaddleEvent({ event_id: 'evt_2', event_type: 'subscription.updated', data: { id: 'sub_1', status: 'active', custom_data: { userId: '00000000-0000-4000-8000-000000000001', coupleId: 'pas-un-uuid' }, current_billing_period: { ends_at: '2027-01-03T10:00:00Z' }, scheduled_change: { action: 'cancel' }, items: [{ price: { id: 'pri_1' } }] } });
  assert.equal(ev?.coupleId, null); assert.equal(ev?.userId, '00000000-0000-4000-8000-000000000001');
  assert.equal(ev?.cancelScheduled, true); assert.deepEqual(ev?.priceIds, ['pri_1']);
  assert.equal(ev?.periodEndsAt?.toISOString(), '2027-01-03T10:00:00.000Z');
  assert.equal(parsePaddleEvent({ event_id: 'evt_3', event_type: 'transaction.completed', data: { id: 'txn_1', status: 'completed' } }), null);
  assert.equal(parsePaddleEvent(null), null);
});

test('Google Play : état simplifié, dernière échéance, identifiant de compte masqué', () => {
  const s = parsePlaySubscription({ subscriptionState: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', externalAccountIdentifiers: { obfuscatedExternalAccountId: 'abc' },
    lineItems: [{ productId: 'guiggol_pro', expiryTime: '2026-12-01T00:00:00Z' }, { productId: 'guiggol_pro', expiryTime: '2027-01-01T00:00:00Z', autoRenewingPlan: { autoRenewEnabled: true } }] });
  assert.deepEqual([s.state, s.productId, s.expiresAt?.toISOString(), s.autoRenew, s.acknowledged, s.accountId], ['grace', 'guiggol_pro', '2027-01-01T00:00:00.000Z', true, false, 'abc']);
  assert.equal(parsePlaySubscription({}).state, 'unknown');
  const id = playAccountId('00000000-0000-4000-8000-000000000001', 's'.repeat(40));
  assert.ok(id.length <= 64 && !id.includes('0000-4000'));
});

test('messages d’abonnement dans les trois langues, avec la date ; aucun prix en francs guinéens', () => {
  for (const l of ['fr', 'en', 'zh'] as const) for (const c of ['trial_end', 'period_end', 'om_approved', 'om_rejected', 'pro_active']) {
    const m = billingMessage(l, c, '2027-01-15T00:00:00Z');
    assert.ok(m && m.subject && m.text, `${l}.${c}`);
    assert.doesNotMatch(m.text, /GNF|franc/i);
  }
  assert.match(billingMessage('fr', 'trial_end', '2027-01-15T00:00:00Z')!.text, /15 janvier 2027/);
  assert.equal(billingMessage('fr', 'inconnu'), null);
});

test('configuration : moyen sans réglage non proposé ; Orange Money par défaut sur le numéro de l’équipe', () => {
  const c = billingConfigFromEnv({}, 'x'.repeat(40), null);
  assert.equal(c.orangeMoneyNumber, '+224629303822'); assert.equal(c.paddle, null); assert.equal(c.play?.verifier, null);
  assert.deepEqual(c.adminEmails, ['naamoutech1@gmail.com']);
  const p = billingConfigFromEnv({ PADDLE_CLIENT_TOKEN: 't', PADDLE_PRICE_ID: 'p', PADDLE_WEBHOOK_SECRET: 's', ORANGE_MONEY_ENABLED: '0' }, 'x'.repeat(40), null);
  assert.equal(p.paddle?.env, 'sandbox'); assert.equal(p.orangeMoneyNumber, null);
});
