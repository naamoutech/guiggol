import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificationDaysLeft, canWriteOrJoin, verificationDueAt } from '../src/identity.ts';

const signup = new Date('2026-12-01T10:00:00Z');
const at = (days: number) => new Date(signup.getTime() + days * 86_400_000);

test('délai de 10 jours après l’inscription', () => {
  assert.equal(verificationDueAt(signup).toISOString(), '2026-12-11T10:00:00.000Z');
  assert.equal(verificationDaysLeft(signup, signup), 10);
  assert.equal(verificationDaysLeft(signup, at(9.5)), 1);
  assert.equal(verificationDaysLeft(signup, at(11)), 0);
});

test('non certifié : autorisé pendant le délai, bloqué après', () => {
  assert.equal(canWriteOrJoin(false, signup, at(10)), true);
  assert.equal(canWriteOrJoin(false, signup, at(10.01)), false);
  assert.equal(canWriteOrJoin(true, signup, at(400)), true);
});
