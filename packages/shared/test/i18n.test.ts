import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (lang: string) => JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8'));

const keys = (obj: Record<string, unknown>, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]);

test('français, anglais et chinois ont exactement les mêmes clés', () => {
  assert.deepEqual(keys(load('fr')).sort(), keys(load('en')).sort());
  assert.deepEqual(keys(load('fr')).sort(), keys(load('zh')).sort());
});

test('les variables {...} sont identiques dans les trois langues', () => {
  const flat = (o: Record<string, unknown>, p = ''): Record<string, string> => Object.entries(o).reduce((acc, [k, v]) =>
    typeof v === 'object' && v !== null ? { ...acc, ...flat(v as Record<string, unknown>, p + k + '.') } : { ...acc, [p + k]: String(v) }, {} as Record<string, string>);
  const fr = flat(load('fr'));
  for (const lang of ['en', 'zh']) {
    const other = flat(load(lang));
    for (const k of Object.keys(fr)) assert.deepEqual((other[k]!.match(/\{\w+\}/g) ?? []).sort(), (fr[k]!.match(/\{\w+\}/g) ?? []).sort(), `${lang} ${k}`);
  }
});

test('aucun texte ne promet un chiffrement de bout en bout', () => {
  for (const lang of ['fr', 'en', 'zh']) {
    const all = JSON.stringify(load(lang)).toLowerCase();
    // Les seules mentions autorisées sont des négations explicites.
    const mentions = all.match(/(bout en bout|end-to-end|端到端)/g) ?? [];
    const negations = all.match(/(n'utilise pas de chiffrement de bout en bout|does not use end-to-end|未使用端到端)/g) ?? [];
    assert.equal(mentions.length, negations.length, lang);
  }
});
