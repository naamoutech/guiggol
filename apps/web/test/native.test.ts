// Appli native (D-087) : lecture du lien de retour de connexion ; hors appli, rien ne s'active.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAuthReturn, isNativeApp, nativePlatform, exitNativeApp } from '../lib/native';

test('lien de retour : relais, erreur connue, erreur inventée neutralisée, autres liens ignorés', () => {
  assert.deepEqual(parseAuthReturn('com.guiggol.app://auth?h=abc_DEF-123'), { h: 'abc_DEF-123' });
  assert.deepEqual(parseAuthReturn('com.guiggol.app://auth?error=cancelled'), { error: 'cancelled' });
  assert.deepEqual(parseAuthReturn('com.guiggol.app://auth?error=<script>'), { error: 'provider' });
  assert.equal(parseAuthReturn('https://app.guiggol.com/auth?h=x'), null);
  assert.equal(parseAuthReturn('com.autre.app://auth?h=x'), null);
});

test('dans un navigateur (sans pont natif) : mode web normal', () => {
  assert.equal(isNativeApp(), false);
  assert.equal(nativePlatform(), null);
  assert.equal(exitNativeApp(), false);
});
