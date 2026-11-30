import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomToken, hmac, sixDigitCode } from '../src/core/crypto.ts';
import { createSession, checkSession, sessionCookie, readSessionToken, SESSION_MAX_MS, offlineMarker } from '../src/core/session.ts';
import { checkCsrf } from '../src/core/csrf.ts';
import { issueCode, codeMatches } from '../src/core/otp.ts';
import { documentFingerprint, personFingerprint, normalizeName, normalizeDocumentNumber } from '../src/core/identity-fingerprint.ts';
import { toE164 } from '../src/core/phone.ts';
import { createInvitation, checkInvitation, invitationLink } from '../src/core/invitation.ts';
import { hit, MemoryStore, RULES } from '../src/core/rate-limit.ts';

const SECRET = 'x'.repeat(40);
const now = new Date('2026-12-01T10:00:00Z');

test('jetons : 256 bits, uniques ; secret HMAC trop court refusé', () => {
  const a = randomToken(), b = randomToken();
  assert.equal(a.length, 43); assert.notEqual(a, b);
  assert.throws(() => hmac('court', 'x'));
  assert.equal(hmac(SECRET, 'x').length, 32);
});

test('codes à 6 chiffres, zéros initiaux conservés', () => {
  for (let i = 0; i < 2000; i++) assert.match(sixDigitCode(), /^\d{6}$/);
});

test('session : seule l’empreinte est stockée ; révoquée, expirée, inconnue', () => {
  const s = createSession(now);
  assert.equal(s.expiresAt.getTime() - now.getTime(), SESSION_MAX_MS);
  const row = { tokenHash: s.tokenHash, expiresAt: s.expiresAt, revokedAt: null };
  assert.equal(checkSession(s.token, row, now), 'valid');
  assert.equal(checkSession(randomToken(), row, now), 'unknown');
  assert.equal(checkSession(s.token, { ...row, revokedAt: now }, now), 'revoked');
  assert.equal(checkSession(s.token, row, new Date(s.expiresAt.getTime())), 'expired');
  assert.equal(checkSession(s.token, null, now), 'unknown');
});

test('cookie __Host- : HttpOnly, Secure, SameSite=Lax, Path=/, sans Domain ; lecture stricte', () => {
  const s = createSession(now);
  const c = sessionCookie(s.token);
  for (const part of ['__Host-guiggol_session=', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=7776000']) assert.ok(c.includes(part), part);
  assert.ok(!/Domain=/i.test(c));
  assert.equal(readSessionToken(`a=1; __Host-guiggol_session=${s.token}; b=2`), s.token);
  assert.equal(readSessionToken('__Host-guiggol_session=<script>'), null);
  assert.equal(readSessionToken(undefined), null);
  assert.equal(offlineMarker('u1', now).trustedUntil, '2026-12-31T10:00:00.000Z');
});

test('CSRF : lecture libre ; écriture exige origine autorisée et en-tête', () => {
  const allowed = ['https://app.guiggol.com'];
  assert.equal(checkCsrf({ method: 'GET', headers: {} }, allowed), 'ok');
  assert.equal(checkCsrf({ method: 'POST', headers: {} }, allowed), 'missing_origin');
  assert.equal(checkCsrf({ method: 'POST', origin: 'https://evil.example', headers: { 'x-guiggol-request': '1' } }, allowed), 'bad_origin');
  assert.equal(checkCsrf({ method: 'POST', origin: 'https://app.guiggol.com', headers: {} }, allowed), 'missing_header');
  assert.equal(checkCsrf({ method: 'DELETE', origin: 'https://app.guiggol.com', headers: { 'x-guiggol-request': '1' } }, allowed), 'ok');
});

test('code : lié au canal et à l’usage ; espaces tolérés ; saisie non numérique refusée', () => {
  const { code, codeHash } = issueCode(SECRET, 'awa@example.com', 'signup');
  assert.equal(codeMatches(SECRET, 'awa@example.com', 'signup', code, codeHash), true);
  assert.equal(codeMatches(SECRET, 'awa@example.com', 'signup', code.slice(0, 3) + ' ' + code.slice(3), codeHash), true);
  assert.equal(codeMatches(SECRET, 'autre@example.com', 'signup', code, codeHash), false);
  assert.equal(codeMatches(SECRET, 'awa@example.com', 'recovery', code, codeHash), false);
  assert.equal(codeMatches(SECRET, 'awa@example.com', 'signup', 'abcdef', codeHash), false);
});

test('empreintes de certification : stables malgré accents, casse, espaces et ordre des noms', () => {
  assert.equal(normalizeDocumentNumber(' gn-123 456 '), 'GN123456');
  assert.equal(normalizeName('Diallo  Thierno Ousmane'), normalizeName('THIERNO ousmane DIALLO'));
  assert.equal(normalizeName('Hélène Béavogui'), 'BEAVOGUI HELENE');
  const a = documentFingerprint(SECRET, 'gn', 'national_id', 'GN 123-456');
  const b = documentFingerprint(SECRET, 'GN', 'national_id', 'gn123456');
  assert.deepEqual(a, b); assert.equal(a.length, 32);
  assert.notDeepEqual(a, documentFingerprint(SECRET, 'GN', 'passport', 'GN123456'));
  assert.deepEqual(personFingerprint(SECRET, 'Awa Camara', '1995-01-01', 'GN'), personFingerprint(SECRET, 'CAMARA awa', '1995-01-01', 'gn'));
  assert.notDeepEqual(personFingerprint(SECRET, 'Awa Camara', '1995-01-01', 'GN'), personFingerprint(SECRET, 'Awa Camara', '1995-01-02', 'GN'));
  assert.throws(() => documentFingerprint(SECRET, 'GN', 'passport', '12'));
  assert.throws(() => personFingerprint(SECRET, 'A', '01/01/1995', 'GN'));
});

test('téléphone E.164 : Guinée et France', () => {
  assert.equal(toE164('622 12 34 56', 'GN'), '+224622123456');
  assert.equal(toE164('00224 622-12-34-56', 'FR'), '+224622123456');
  assert.equal(toE164('06 12 34 56 78', 'FR'), '+33612345678');
  assert.equal(toE164('+33 6 12 34 56 78', 'GN'), '+33612345678');
  assert.equal(toE164('12345', 'GN'), null);
  assert.equal(toE164('+224 522 12 34 56', 'GN'), null);
  assert.equal(toE164('0012', 'FR'), null);
});

test('invitation : 7 jours, jeton dans le fragment, refus inconnue, utilisée, expirée, la sienne, déjà en couple', () => {
  const inv = createInvitation(now);
  assert.ok(invitationLink('https://app.guiggol.com/', inv.token).startsWith('https://app.guiggol.com/rejoindre#'));
  const row = { tokenHash: inv.tokenHash, expiresAt: inv.expiresAt, acceptedAt: null, createdBy: 'awa' };
  assert.equal(checkInvitation(inv.token, row, 'moussa', false, now), 'ok');
  assert.equal(checkInvitation('faux', row, 'moussa', false, now), 'unknown');
  assert.equal(checkInvitation(inv.token, { ...row, acceptedAt: now }, 'moussa', false, now), 'used');
  assert.equal(checkInvitation(inv.token, row, 'moussa', false, inv.expiresAt), 'expired');
  assert.equal(checkInvitation(inv.token, row, 'awa', false, now), 'own_invitation');
  assert.equal(checkInvitation(inv.token, row, 'moussa', true, now), 'already_in_couple');
});

test('limites : 3 codes par destination en 15 minutes, puis attente indiquée ; nouvelle fenêtre', async () => {
  const st = new MemoryStore(); const t0 = Date.parse('2026-12-01T10:00:00Z');
  for (let i = 0; i < 3; i++) assert.equal((await hit(st, RULES.codePerDestination, '+224622123456', t0 + i)).allowed, true);
  const blocked = await hit(st, RULES.codePerDestination, '+224622123456', t0 + 60_000);
  assert.equal(blocked.allowed, false); assert.equal(blocked.retryAfterMs, 14 * 60_000);
  assert.equal((await hit(st, RULES.codePerDestination, '+224699999999', t0)).allowed, true);
  assert.equal((await hit(st, RULES.codePerDestination, '+224622123456', t0 + 15 * 60_000)).allowed, true);
});
