// Date de naissance saisie au clavier : barres ajoutées toutes seules, dates impossibles refusées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mask, textToIso } from '../lib/fields';

test('JJ/MM/AAAA : saisie, barres et validation', () => {
  assert.equal(mask('15031995', false), '15/03/1995');
  assert.equal(mask('15/0', false), '15/0');
  assert.equal(mask('1503199599', false), '15/03/1995');
  assert.equal(textToIso('15/03/1995', false), '1995-03-15');
  assert.equal(textToIso('31/02/1995', false), '');
  assert.equal(textToIso('15/03/19', false), '');
});

test('chinois : AAAA/MM/JJ', () => {
  assert.equal(mask('19950315', true), '1995/03/15');
  assert.equal(textToIso('1995/03/15', true), '1995-03-15');
});
