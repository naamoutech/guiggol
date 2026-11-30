import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, type Actor, type Action, type Resource } from '../src/access-policy.ts';
import { checkCode, canResend, messageBudgetAllows, deliveryFor, CODE_TTL_MS } from '../src/verification-code.ts';
import { isAdult, ageOn, parseIsoDate } from '../src/age.ts';

// --- Matrice de permissions (T-003, T-004) -------------------------------------
const C1 = 'couple-1', C2 = 'couple-2';
const owner: Actor = { userId: 'A', sessionRevoked: false, activeCoupleId: C1 };
const partner: Actor = { userId: 'B', sessionRevoked: false, activeCoupleId: C1 };
const thirdParty: Actor = { userId: 'X', sessionRevoked: false, activeCoupleId: C2 };
const revoked: Actor = { userId: 'A', sessionRevoked: true, activeCoupleId: C1 };
const exPartner: Actor = { userId: 'B', sessionRevoked: false, activeCoupleId: null };

const personal: Resource = { ownerUserId: 'A', deleted: false, activeShareCoupleIds: [] };
const shared: Resource = { ownerUserId: 'A', deleted: false, activeShareCoupleIds: [C1] };
const deleted: Resource = { ownerUserId: 'A', deleted: true, activeShareCoupleIds: [C1] };
const ALL: Action[] = ['read', 'download', 'update', 'share', 'revoke', 'delete'];

test('le propriétaire peut tout faire sur sa ressource', () => {
  for (const a of ALL) assert.equal(can(owner, a, personal).allowed, true, a);
});

test('le partenaire ne voit rien d’un contenu personnel', () => {
  for (const a of ALL) assert.equal(can(partner, a, personal).allowed, false, a);
});

test('le partenaire lit et télécharge un contenu partagé, sans le modifier ni le repartager', () => {
  assert.equal(can(partner, 'read', shared).allowed, true);
  assert.equal(can(partner, 'download', shared).allowed, true);
  for (const a of ['update', 'share', 'revoke', 'delete'] as Action[]) {
    assert.deepEqual(can(partner, a, shared), { allowed: false, reason: 'not_owner' }, a);
  }
});

test('un tiers d’un autre couple n’accède jamais, même à un contenu partagé', () => {
  for (const a of ALL) assert.equal(can(thirdParty, a, shared).allowed, false, a);
});

test('anonyme et session révoquée sont refusés', () => {
  for (const a of ALL) {
    assert.deepEqual(can(null, a, shared), { allowed: false, reason: 'no_actor' });
    assert.deepEqual(can(revoked, a, personal), { allowed: false, reason: 'session_revoked' });
  }
});

test('une ressource supprimée n’est plus accessible, même au propriétaire', () => {
  for (const a of ALL) assert.equal(can(owner, a, deleted).allowed, false, a);
});

test('après révocation du partage, le partenaire perd l’accès', () => {
  const afterRevoke: Resource = { ...shared, activeShareCoupleIds: [] };
  assert.deepEqual(can(partner, 'read', afterRevoke), { allowed: false, reason: 'not_shared' });
});

test('après avoir quitté le couple, l’ex-partenaire perd l’accès', () => {
  assert.equal(can(exPartner, 'read', shared).allowed, false);
});

test('partager exige un couple actif', () => {
  const single: Actor = { ...owner, activeCoupleId: null };
  assert.deepEqual(can(single, 'share', personal), { allowed: false, reason: 'owner_has_no_couple' });
});

// --- Codes de vérification -----------------------------------------------------
const t0 = new Date('2026-11-29T10:00:00Z');
const fresh = { createdAt: t0, expiresAt: new Date(t0.getTime() + CODE_TTL_MS), attempts: 0, consumedAt: null };

test('code correct dans le délai : valide', () => {
  assert.equal(checkCode(fresh, true, new Date(t0.getTime() + 60_000)), 'valid');
});
test('code faux : refusé sans révéler autre chose', () => {
  assert.equal(checkCode(fresh, false, t0), 'wrong_code');
});
test('code expiré après 10 minutes, même correct', () => {
  assert.equal(checkCode(fresh, true, new Date(t0.getTime() + CODE_TTL_MS)), 'expired');
});
test('bloqué après 5 essais, même correct', () => {
  assert.equal(checkCode({ ...fresh, attempts: 5 }, true, t0), 'too_many_attempts');
});
test('un code déjà utilisé ne resert pas', () => {
  assert.equal(checkCode({ ...fresh, consumedAt: t0 }, true, t0), 'already_used');
});
test('renvoi temporisé à 60 secondes', () => {
  assert.equal(canResend(t0, new Date(t0.getTime() + 59_000)), false);
  assert.equal(canResend(t0, new Date(t0.getTime() + 60_000)), true);
  assert.equal(canResend(null, t0), true);
});
test('aucun SMS : e-mail pour une adresse, WhatsApp pour un téléphone', () => {
  assert.equal(deliveryFor('email'), 'email');
  assert.equal(deliveryFor('phone'), 'whatsapp');
});
test('plafond WhatsApp de 10 USD respecté', () => {
  assert.equal(messageBudgetAllows(9_970_000, 30_000), true);
  assert.equal(messageBudgetAllows(9_980_000, 30_000), false);
});

// --- Âge (D-4) -----------------------------------------------------------------
test('18 ans le jour même : accepté ; la veille : refusé', () => {
  assert.equal(isAdult('2008-11-29', '2026-11-29'), true);
  assert.equal(isAdult('2008-11-30', '2026-11-29'), false);
});
test('né un 29 février', () => {
  assert.equal(ageOn('2008-02-29', '2026-02-28'), 17);
  assert.equal(ageOn('2008-02-29', '2026-03-01'), 18);
});
test('dates invalides refusées', () => {
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('29/11/2008'), null);
  assert.equal(isAdult('n’importe quoi', '2026-11-29'), false);
});
