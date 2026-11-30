import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextState, retryDelayMs } from '../src/outbox.ts';

test('outbox : parcours normal jusqu’à « sauvegardé »', () => {
  assert.equal(nextState('local', 'enqueue'), 'pending');
  assert.equal(nextState('pending', 'server_ack'), 'sent');
  assert.equal(nextState('sent', 'delivered'), 'received');
  assert.equal(nextState('received', 'verified'), 'saved');
});

test('outbox : jamais de faux succès ni de retour en arrière', () => {
  assert.equal(nextState('local', 'verified'), null);
  assert.equal(nextState('pending', 'verified'), null);
  assert.equal(nextState('saved', 'error'), null);
  assert.equal(nextState('saved', 'retry'), null);
});

test('outbox : échec et conflit visibles, reprise possible', () => {
  assert.equal(nextState('pending', 'error'), 'failed');
  assert.equal(nextState('pending', 'version_mismatch'), 'conflict');
  assert.equal(nextState('failed', 'retry'), 'pending');
  assert.equal(nextState('conflict', 'retry'), 'pending');
});

test('reprise : exponentielle, plafonnée à 5 minutes, avec jitter', () => {
  assert.equal(retryDelayMs(0, () => 0.999), 999);
  assert.equal(retryDelayMs(3, () => 0.5), 4000);
  assert.equal(retryDelayMs(30, () => 0.999), 299_700);
  assert.equal(retryDelayMs(5, () => 0), 0);
});
