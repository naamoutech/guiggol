import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, hasPremium, trialAllowed, trialEnd, trialReminderDue, premiumFor, type Subscription } from '../src/subscription.ts';
import { cercleOpen, checkGroup, matchScore, sanction, type CercleCouple } from '../src/cercle.ts';

const D = 86_400_000, t0 = new Date('2026-12-01T00:00:00Z'), at = (d: number) => new Date(t0.getTime() + d * D);
const sub = (p: Partial<Subscription>): Subscription => ({ payerId: 'a', trialEndsAt: null, periodEndsAt: null, canceledAt: null, paymentFailedAt: null, ...p });

test('essai 14 jours, puis payant, résiliation gardée jusqu’à la fin, puis expiré', () => {
  const s = sub({ trialEndsAt: trialEnd(t0) });
  assert.equal(stateOf(s, at(13)), 'trialing'); assert.equal(stateOf(s, at(15)), 'expired');
  const paid = sub({ trialEndsAt: trialEnd(t0), periodEndsAt: at(44) });
  assert.equal(stateOf(paid, at(20)), 'active');
  const canceled = { ...paid, canceledAt: at(25) };
  assert.equal(stateOf(canceled, at(30)), 'canceled'); assert.equal(hasPremium('canceled'), true);
  assert.equal(stateOf(canceled, at(45)), 'expired'); assert.equal(stateOf(null, t0), 'none');
});

test('paiement refusé : 7 jours de grâce, puis plus de Premium', () => {
  const s = sub({ periodEndsAt: at(30), paymentFailedAt: at(30) });
  assert.equal(stateOf(s, at(33)), 'grace'); assert.equal(stateOf(s, at(38)), 'expired'); assert.equal(hasPremium('expired'), false);
});

test('un seul essai par personne : un nouveau couple ne redonne pas d’essai', () => {
  const used = { userIds: new Set(['a']), personKeys: new Set(['P-b']) };
  assert.equal(trialAllowed([{ userId: 'c', personKey: null }, { userId: 'd', personKey: 'P-d' }], used), true);
  assert.equal(trialAllowed([{ userId: 'a', personKey: null }, { userId: 'd', personKey: null }], used), false);
  assert.equal(trialAllowed([{ userId: 'nouveau-compte', personKey: 'P-b' }, { userId: 'd', personKey: null }], used), false);
});

test('rappel 2 jours avant la fin de l’essai, une seule fois', () => {
  const s = sub({ trialEndsAt: trialEnd(t0) });
  assert.equal(trialReminderDue(s, at(11), false), false); assert.equal(trialReminderDue(s, at(12.5), false), true);
  assert.equal(trialReminderDue(s, at(12.5), true), false); assert.equal(trialReminderDue({ ...s, canceledAt: at(5) }, at(12.5), false), false);
});

test('un abonnement pour les deux ; il suit celui qui paie', () => {
  const s = [sub({ payerId: 'a', periodEndsAt: at(30) })];
  assert.equal(premiumFor('b', ['a', 'b'], s, at(1)), true);
  assert.equal(premiumFor('b', ['b', 'x'], s, at(1)), false);
});

const couple = (id: string, m: [string, string], o: Partial<CercleCouple> = {}): CercleCouple => ({ coupleId: id, members: m, consents: new Set(m), allCertified: true, banned: new Set(), locale: 'fr', stage: 'maries', ...o });

test('Cercle : ouvert seulement si les deux disent oui et sont certifiés', () => {
  assert.equal(cercleOpen(couple('A', ['a1', 'a2'])), true);
  assert.equal(cercleOpen(couple('A', ['a1', 'a2'], { consents: new Set(['a1']) })), false);
  assert.equal(cercleOpen(couple('A', ['a1', 'a2'], { allCertified: false })), false);
});

test('Cercle : jamais en tête-à-tête ; les partenaires lisent tout', () => {
  const A = couple('A', ['a1', 'a2']), B = couple('B', ['b1', 'b2']);
  assert.deepEqual(checkGroup(['a1', 'b1'], [A, B]), { ok: false, reason: 'no_full_couple' });
  const g = checkGroup(['a1', 'a2', 'b1'], [A, B]);
  assert.ok(g.ok && g.readers.length === 4 && g.readers.includes('b2'));
  assert.deepEqual(checkGroup(['a1', 'a2', 'x'], [A, B]), { ok: false, reason: 'not_member' });
  assert.deepEqual(checkGroup(['a1', 'a2', 'b1'], [A, couple('B', ['b1', 'b2'], { consents: new Set(['b1']) })]), { ok: false, reason: 'couple_closed' });
  assert.deepEqual(checkGroup(['a1', 'a2', 'b1'], [A, couple('B', ['b1', 'b2'], { banned: new Set(['b1']) })]), { ok: false, reason: 'banned_member' });
});

test('Cercle : mise en relation sans photo, sanction à la récidive', () => {
  const a = { locale: 'fr', stage: 'maries' as const }, b = { locale: 'fr', stage: 'maries' as const };
  assert.equal(matchScore(a, b, 'argent', 'argent'), 4); assert.equal(matchScore(a, { ...b, locale: 'en' }, 'argent', 'argent'), 0);
  assert.equal(sanction(0), 'none'); assert.equal(sanction(1), 'reminder'); assert.equal(sanction(2), 'banned');
});
