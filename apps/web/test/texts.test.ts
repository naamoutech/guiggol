// B-05 : les trois langues ont les mêmes clés et les mêmes variables {x} ; aucun texte vide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { web } from '../lib/texts.ts';
import { detectPlatform } from '../lib/install.tsx';

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test('mêmes clés, mêmes variables, aucun texte vide en FR, EN et 中文', () => {
  const keys = Object.keys(web.fr).sort();
  for (const l of ['en', 'zh'] as const) {
    assert.deepEqual(Object.keys(web[l]).sort(), keys, `clés ${l}`);
    for (const k of keys) {
      const fr = (web.fr as Record<string, string>)[k]!, other = (web[l] as Record<string, string>)[k]!;
      assert.ok(other.trim().length > 0, `${l}.${k} vide`);
      assert.deepEqual(vars(other), vars(fr), `${l}.${k} : variables`);
    }
  }
});

test('le chinois est bien en chinois (pas de texte français oublié)', () => {
  const latinOnly = Object.entries(web.zh).filter(([k, v]) => !/[一-鿿]/.test(v) && !['langName', 'phone', 'or'].includes(k) && !/GUIGGOL|WhatsApp|Facebook/.test(v));
  assert.deepEqual(latinOnly, []);
});

test('installation : plateforme détectée correctement', () => {
  assert.equal(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'ios');
  assert.equal(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios'); // iPad récent
  assert.equal(detectPlatform('Mozilla/5.0 (Linux; Android 14; SM-A146B)'), 'android');
  assert.equal(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
});
