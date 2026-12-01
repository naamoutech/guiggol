import type { CountryCode } from '../../../packages/shared/src/countries.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../src/app/auth.service.ts';
import { CoupleService } from '../src/app/couple.service.ts';
import { IdentityService, checkUpload } from '../src/app/identity.service.ts';
import { MemoryRepo, fakeHasher, CapturingSender, TestClock, SeqIds } from '../src/app/memory.ts';
import { MemoryStore } from '../src/core/rate-limit.ts';
import { AppError } from '../src/app/ports.ts';

const SECRET = 's'.repeat(40);
function setup(opts: { whatsappEnabled?: boolean } = {}) {
  const repo = new MemoryRepo(), clock = new TestClock(new Date('2026-12-01T10:00:00Z')), ids = new SeqIds(), sender = new CapturingSender();
  const deleted: string[] = [];
  const identity = new IdentityService({ repo, clock, secret: SECRET, deleteImage: async r => { deleted.push(r); } });
  const auth = new AuthService({ repo, hasher: fakeHasher, sender, clock, ids, limits: new MemoryStore(), codeSecret: SECRET, ...opts });
  const couple = new CoupleService({ repo, clock, ids, appOrigin: 'https://app.guiggol.com', isVerified: id => identity.isVerified(id) });
  return { repo, clock, sender, auth, couple, identity, deleted };
}
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: unknown) => e instanceof AppError && e.code === code);
async function signup(t: ReturnType<typeof setup>, identifier: string, name: string, birth = '1995-01-01', country: CountryCode = 'GN') {
  await t.auth.startSignup({ identifier, country, displayName: name, birthDate: birth, password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, ip: '1.1.1.1' });
  return t.auth.verifySignup({ identifier, country, code: t.sender.last().code, device: 'Navigateur' });
}

test('inscription e-mail : code par e-mail, compte activé seulement après le code, session valide', async () => {
  const t = setup();
  await t.auth.startSignup({ identifier: ' Awa@Example.com ', country: 'GN', displayName: 'Awa', birthDate: '1995-01-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, ip: '1.1.1.1' });
  assert.equal(t.sender.last().kind, 'email'); assert.equal(t.sender.last().to, 'awa@example.com');
  const u = [...t.repo.users.values()][0]!; assert.equal(u.status, 'pending');
  const s = await t.auth.verifySignup({ identifier: 'awa@example.com', country: 'GN', code: t.sender.last().code, device: 'iPhone' });
  assert.equal(t.repo.users.get(s.userId)!.status, 'active');
  assert.equal((await t.auth.authenticate(s.token)).userId, s.userId);
  assert.ok(t.repo.sessions.every(x => !x.tokenHash.toString('hex').includes(s.token)), 'jeton jamais stocké en clair');
});

test('inscription téléphone : code par WhatsApp, dépense suivie ; jamais de SMS', async () => {
  const t = setup();
  await signup(t, '622 12 34 56', 'Moussa');
  assert.equal(t.sender.last().kind, 'whatsapp'); assert.equal(t.sender.last().to, '+224622123456');
  assert.equal(await t.repo.otpSpend('2026-12'), 25_000);
  assert.ok(t.sender.sent.every(s => s.kind !== ('sms' as string)));
});

test('refus : moins de 18 ans, conditions non acceptées, mot de passe faible, e-mail invalide', async () => {
  const t = setup(); const base = { identifier: 'a@b.co', country: 'FR' as const, displayName: 'X', password: 'motdepasse', locale: 'fr' as const, acceptedTerms: true, ip: '1' };
  await rejects(t.auth.startSignup({ ...base, birthDate: '2009-01-01' }), 'must_be_adult');
  await rejects(t.auth.startSignup({ ...base, birthDate: '1990-01-01', acceptedTerms: false }), 'terms_required');
  await rejects(t.auth.startSignup({ ...base, birthDate: '1990-01-01', password: 'court' }), 'weak_password');
  await rejects(t.auth.startSignup({ ...base, birthDate: '1990-01-01', identifier: 'pas-un-email@' }), 'invalid_email');
});

test('code : faux code compté, 5 essais puis blocage ; expiré après 10 minutes', async () => {
  const t = setup();
  await t.auth.startSignup({ identifier: 'b@ex.com', country: 'FR', displayName: 'B', birthDate: '1990-01-01', password: 'motdepasse', locale: 'fr', acceptedTerms: true, ip: '2' });
  const good = t.sender.last().code; const bad = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await rejects(t.auth.verifySignup({ identifier: 'b@ex.com', country: 'FR', code: bad, device: 'x' }), 'wrong_code');
  await rejects(t.auth.verifySignup({ identifier: 'b@ex.com', country: 'FR', code: good, device: 'x' }), 'too_many_attempts');
  t.clock.advance(61_000);
  await t.auth.sendCode('email', 'b@ex.com', 'signup', 'fr', '2');
  t.clock.advance(10 * 60_000);
  await rejects(t.auth.verifySignup({ identifier: 'b@ex.com', country: 'FR', code: t.sender.last().code, device: 'x' }), 'expired');
});

test('renvoi : attendre 60 s ; 3 codes maximum par destination en 15 minutes', async () => {
  const t = setup();
  await t.auth.startSignup({ identifier: 'c@ex.com', country: 'FR', displayName: 'C', birthDate: '1990-01-01', password: 'motdepasse', locale: 'fr', acceptedTerms: true, ip: '3' });
  await rejects(t.auth.sendCode('email', 'c@ex.com', 'signup', 'fr', '3'), 'resend_too_soon');
  t.clock.advance(61_000); await t.auth.sendCode('email', 'c@ex.com', 'signup', 'fr', '3');
  t.clock.advance(61_000); await rejects(t.auth.sendCode('email', 'c@ex.com', 'signup', 'fr', '3'), 'rate_limited');
});

test('plafond WhatsApp de 10 USD par mois : envois bloqués au-delà', async () => {
  const t = setup(); await t.repo.addOtpSpend('2026-12', 9_990_000);
  await rejects(t.auth.startSignup({ identifier: '622000000', country: 'GN', displayName: 'D', birthDate: '1990-01-01', password: 'motdepasse', locale: 'fr', acceptedTerms: true, ip: '4' }), 'whatsapp_budget_reached');
});

test('pas d’énumération : un e-mail déjà inscrit reçoit la même réponse, sans nouveau compte', async () => {
  const t = setup(); await signup(t, 'awa@example.com', 'Awa');
  const n = t.repo.users.size; const sent = t.sender.sent.length;
  const r = await t.auth.startSignup({ identifier: 'awa@example.com', country: 'GN', displayName: 'Autre', birthDate: '1990-01-01', password: 'motdepasse', locale: 'fr', acceptedTerms: true, ip: '5' });
  assert.equal(r.status, 'code_sent'); assert.equal(t.repo.users.size, n); assert.equal(t.sender.sent.length, sent);
});

test('connexion : bon mot de passe ; mauvais = même erreur que compte inconnu ; session révoquée refusée', async () => {
  const t = setup(); await signup(t, 'awa@example.com', 'Awa');
  const s = await t.auth.login({ identifier: 'awa@example.com', country: 'GN', password: 'motdepasse-solide', device: 'PC', ip: '6' });
  await rejects(t.auth.login({ identifier: 'awa@example.com', country: 'GN', password: 'faux-mot-de-passe', device: 'PC', ip: '6' }), 'invalid_credentials');
  await rejects(t.auth.login({ identifier: 'inconnu@example.com', country: 'GN', password: 'faux-mot-de-passe', device: 'PC', ip: '6' }), 'invalid_credentials');
  const { sessionId } = await t.auth.authenticate(s.token);
  await t.auth.revoke(s.userId, sessionId);
  await rejects(t.auth.authenticate(s.token), 'unauthenticated');
  await rejects(t.auth.authenticate(null), 'unauthenticated');
});

test('couple : création, invitation, acceptation ; jamais plus de 2 ; pas sa propre invitation ; lien à usage unique', async () => {
  const t = setup();
  const a = await signup(t, 'awa@example.com', 'Awa'); const b = await signup(t, 'moussa@example.com', 'Moussa'); const c = await signup(t, 'tiers@example.com', 'Tiers');
  await t.couple.createCouple(a.userId, '2025-10-15');
  await rejects(t.couple.createCouple(a.userId, null), 'already_in_couple');
  const { link } = await t.couple.invite(a.userId);
  const token = link.split('#')[1]!;
  await rejects(t.couple.accept(a.userId, token), 'invitation_own_invitation');
  await t.couple.accept(b.userId, token);
  await rejects(t.couple.accept(c.userId, token), 'invitation_used');
  await rejects(t.couple.invite(a.userId), 'couple_full');
  assert.equal((await t.repo.activeMembers((await t.repo.activeMembership(a.userId))!.coupleId)).length, 2);
});

test('invitation expirée après 7 jours', async () => {
  const t = setup(); const a = await signup(t, 'awa@example.com', 'Awa'); const b = await signup(t, 'moussa@example.com', 'Moussa');
  await t.couple.createCouple(a.userId, null); const { link } = await t.couple.invite(a.userId);
  t.clock.advance(7 * 24 * 3600_000);
  await rejects(t.couple.accept(b.userId, link.split('#')[1]!), 'invitation_expired');
});

test('certification : photo supprimée d’abord ; doublon de pièce ou de personne refusé ; date de naissance vérifiée', async () => {
  const t = setup();
  const a = await signup(t, 'awa@example.com', 'Awa Camara', '1995-01-01'); const f = await signup(t, 'fanta@example.com', 'Fanta', '1996-06-06');
  const r1 = await t.identity.decide(a.userId, 'img-1', { documentType: 'national_id', country: 'GN', number: 'GN 123-456', fullName: 'CAMARA Awa', birthDate: '1995-01-01', authentic: true }, 'provider');
  assert.deepEqual(r1, { status: 'verified', reason: null });
  assert.deepEqual(t.deleted, ['img-1']);
  const r2 = await t.identity.decide(f.userId, 'img-2', { documentType: 'national_id', country: 'GN', number: 'gn123456', fullName: 'Fanta Sylla', birthDate: '1996-06-06', authentic: true }, 'provider');
  assert.equal(r2.reason, 'document_already_used');
  const r3 = await t.identity.decide(f.userId, 'img-3', { documentType: 'passport', country: 'GN', number: 'P9876543', fullName: 'Awa Camara', birthDate: '1996-06-06', authentic: true }, 'team');
  assert.equal(r3.status, 'verified', 'autre personne (date différente) acceptée');
  const t2 = setup(); const x = await signup(t2, 'x@example.com', 'X', '1990-01-01');
  assert.equal((await t2.identity.decide(x.userId, 'i', { documentType: 'passport', country: 'FR', number: '12AB34567', fullName: 'X Y', birthDate: '1991-01-01', authentic: true }, 'provider')).reason, 'birth_date_mismatch');
  assert.equal((await t2.identity.decide(x.userId, 'j', { documentType: 'passport', country: 'FR', number: '12AB34567', fullName: 'X Y', birthDate: '1990-01-01', authentic: false }, 'provider')).reason, 'document_not_authentic');
  assert.deepEqual(t2.deleted, ['i', 'j'], 'photo supprimée même en cas de refus');
});

test('certification : même personne avec une autre pièce refusée', async () => {
  const t = setup();
  const a = await signup(t, 'awa@example.com', 'Awa', '1995-01-01'); const a2 = await signup(t, 'awa2@example.com', 'Awa bis', '1995-01-01');
  await t.identity.decide(a.userId, 'i1', { documentType: 'national_id', country: 'GN', number: 'GN111111', fullName: 'Awa Camara', birthDate: '1995-01-01', authentic: true }, 'provider');
  const r = await t.identity.decide(a2.userId, 'i2', { documentType: 'passport', country: 'GN', number: 'P2222222', fullName: 'Camara Awa', birthDate: '1995-01-01', authentic: true }, 'provider');
  assert.equal(r.reason, 'person_already_has_account');
});

test('après 10 jours sans certification : impossible de créer ou rejoindre un couple', async () => {
  const t = setup(); const a = await signup(t, 'awa@example.com', 'Awa');
  t.clock.advance(10 * 24 * 3600_000 + 60_000);
  await rejects(t.couple.createCouple(a.userId, null), 'certification_required');
  await t.identity.decide(a.userId, 'i', { documentType: 'national_id', country: 'GN', number: 'GN333333', fullName: 'Awa', birthDate: '1995-01-01', authentic: true }, 'provider');
  assert.ok((await t.couple.createCouple(a.userId, null)).coupleId);
});

test('envoi de la pièce : types et taille contrôlés côté serveur aussi', () => {
  assert.equal(checkUpload('application/pdf', 1000), 'ok');
  assert.equal(checkUpload('image/heic', 5_000_000), 'ok');
  assert.equal(checkUpload('text/plain', 10), 'bad_type');
  assert.equal(checkUpload('image/jpeg', 11 * 1024 * 1024), 'too_big');
  assert.equal(checkUpload('image/jpeg', 0), 'empty');
});

test('WhatsApp désactivé (D-040) : numéro refusé avant tout compte ou envoi, e-mail accepté, aucun avis WhatsApp', async () => {
  const t = setup({ whatsappEnabled: false });
  assert.equal(t.auth.whatsappEnabled, false);
  await rejects(t.auth.startSignup({ identifier: '622 00 00 01', country: 'GN', displayName: 'Mamadou', birthDate: '1995-01-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, ip: '1.1.1.1' }), 'whatsapp_disabled');
  assert.equal(t.repo.users.size, 0); assert.equal(t.sender.sent.length, 0);
  await rejects(t.auth.startRecovery({ identifier: '622 00 00 01', country: 'GN', locale: 'fr', ip: '1.1.1.1' }), 'whatsapp_disabled');
  await rejects(t.auth.sendCode('phone', '+224622000001', 'signup', 'fr', '1.1.1.1'), 'whatsapp_disabled');
  const s = await signup(t, 'awa@example.com', 'Awa');
  assert.equal(t.sender.last().kind, 'email');
  await rejects(t.auth.startChannelChange({ userId: s.userId, identifier: '622 11 22 33', country: 'GN', ip: '1.1.1.1' }), 'whatsapp_disabled');
  assert.ok(t.sender.sent.every(x => x.kind === 'email'));
});

test('tous les pays : inscription par e-mail depuis le Sénégal ou les États-Unis', async () => {
  const t = setup({ whatsappEnabled: false });
  const s = await signup(t, 'fatou@example.com', 'Fatou', '1995-01-01', 'SN');
  assert.equal(t.repo.users.get(s.userId)!.country, 'SN');
  const u = await signup(t, 'john@example.com', 'John', '1990-05-05', 'US');
  assert.equal(t.repo.users.get(u.userId)!.country, 'US');
});
