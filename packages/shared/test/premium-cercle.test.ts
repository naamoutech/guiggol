import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, hasPremium, trialAllowed, trialEnd, trialReminderDue, premiumFor, periodReminderDue, orangeMoneyCheck, addMonths, extendPeriod, planOf, type Subscription } from '../src/subscription.ts';
import { cercleOpen, checkGroup, matchScore, sanction, type CercleCouple } from '../src/cercle.ts';

const D = 86_400_000, t0 = new Date('2026-12-01T00:00:00Z'), at = (d: number) => new Date(t0.getTime() + d * D);
const sub = (p: Partial<Subscription>): Subscription => ({ payerId: 'a', trialEndsAt: null, periodEndsAt: null, canceledAt: null, paymentFailedAt: null, ...p });

test('essai 10 jours, puis payant, résiliation gardée jusqu’à la fin, puis expiré', () => {
  const s = sub({ trialEndsAt: trialEnd(t0) });
  assert.equal(stateOf(s, at(9)), 'trialing'); assert.equal(stateOf(s, at(11)), 'expired');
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

test('rappel 3 jours avant la fin de l’essai, une seule fois', () => {
  const s = sub({ trialEndsAt: trialEnd(t0) });
  assert.equal(trialReminderDue(s, at(6.5), false), false); assert.equal(trialReminderDue(s, at(7.5), false), true);
  assert.equal(trialReminderDue(s, at(7.5), true), false); assert.equal(trialReminderDue({ ...s, canceledAt: at(5) }, at(7.5), false), false);
});

test('rappel de fin de période : seulement sans renouvellement automatique', () => {
  const end = at(30);
  assert.equal(periodReminderDue({ periodEndsAt: end, canceledAt: null, autoRenew: false }, at(27.5)), true);
  assert.equal(periodReminderDue({ periodEndsAt: end, canceledAt: null, autoRenew: false }, at(26.5)), false);
  assert.equal(periodReminderDue({ periodEndsAt: end, canceledAt: null, autoRenew: true }, at(27.5)), false);
  assert.equal(periodReminderDue({ periodEndsAt: end, canceledAt: at(10), autoRenew: true }, at(27.5)), true);
  assert.equal(periodReminderDue({ periodEndsAt: end, canceledAt: null, autoRenew: false }, at(31)), false);
});

test('Orange Money : tolérance de 2 % sur le taux du jour', () => {
  const r = orangeMoneyCheck(43_000, 1, 8_650); // attendu : 4,99 × 8 650 = 43 164
  assert.equal(r.expected, 43_164); assert.equal(r.minimum, 42_301); assert.equal(r.ok, true);
  assert.equal(orangeMoneyCheck(42_300, 1, 8_650).ok, false);
  assert.equal(orangeMoneyCheck(129_492, 3, 8_650).ok, true);
  assert.throws(() => orangeMoneyCheck(1000, 0, 8650)); assert.throws(() => orangeMoneyCheck(1000, 1, 0)); assert.throws(() => orangeMoneyCheck(1000, 13, 8650));
});

test('mois calendaires et prolongation à partir de la fin en cours', () => {
  assert.equal(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal(addMonths(new Date('2028-01-31T10:00:00Z'), 1).toISOString(), '2028-02-29T10:00:00.000Z');
  assert.equal(addMonths(new Date('2026-12-15T00:00:00Z'), 1).toISOString(), '2027-01-15T00:00:00.000Z');
  assert.equal(extendPeriod(at(10), at(2), 1).toISOString(), addMonths(at(10), 1).toISOString());
  assert.equal(extendPeriod(at(1), at(2), 1).toISOString(), addMonths(at(2), 1).toISOString());
});

test('écran abonnement : Pro payé, sinon essai, sinon terminé', () => {
  assert.equal(planOf(at(10), null, at(3)).plan, 'trial');
  assert.equal(planOf(at(10), null, at(11)).plan, 'expired');
  const pro = { ...sub({ periodEndsAt: at(40) }), source: 'orange_money' as const, autoRenew: false };
  assert.equal(planOf(at(10), pro, at(3)).plan, 'pro'); assert.equal(planOf(at(10), pro, at(41)).plan, 'expired');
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
