import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/design-tokens.css', import.meta.url), 'utf8');
const hex = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css);
  if (!m?.[1]) throw new Error(`jeton introuvable : ${name}`);
  return m[1];
};
const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

// WCAG 2.2 AA : 4,5:1 pour le texte courant, 3:1 pour le grand texte et les composants.
const pairs: Array<[string, string, string, number]> = [
  ['texte principal sur crème', 'g-ink', 'g-cream', 4.5],
  ['texte secondaire sur crème', 'g-mauve-gray', 'g-cream', 4.5],
  ['texte principal sur carte rose clair', 'g-ink', 'g-blush', 4.5],
  ['texte secondaire sur carte rose clair (jeton dédié)', 'g-text-muted-on-soft', 'g-blush', 4.5],
  ['blanc sur prune', '#FFFFFF', 'g-plum', 4.5],
  ['libellé blanc sur bouton framboise', '#FFFFFF', 'g-raspberry', 4.5],
  ['état « en attente » sur blanc', 'g-state-pending', '#FFFFFF', 4.5],
  ['état « sauvegardé » sur blanc', 'g-state-saved', '#FFFFFF', 4.5],
  ['état « échec » sur blanc', 'g-state-failed', '#FFFFFF', 4.5],
  ['état « conflit » sur blanc', 'g-state-conflict', '#FFFFFF', 4.5],
  ['Nuit : texte sur fond', 'n-text', 'n-bg', 4.5],
  ['Nuit : texte secondaire sur carte claire', 'n-muted', 'n-surface-2', 4.5],
  ['Nuit : or sur fond', 'n-gold', 'n-bg', 4.5],
  ['Nuit : libellé sur bouton or', 'n-on-gold', 'n-gold', 4.5],
  ['Nuit : framboise sur carte', 'n-pop', 'n-surface-2', 4.5],
  ['Nuit : état « échec » sur carte', 'n-state-failed', 'n-surface-2', 4.5],
  ['Nuit : état « sauvegardé » sur carte', 'n-state-saved', 'n-surface-2', 4.5],
  ['Été : texte sur fond', 'ete-text', 'ete-bg', 4.5],
  ['Été : texte secondaire sur carte', 'ete-muted', 'ete-surface-2', 4.5],
  ['Été : couleur principale sur fond', 'ete-accent', 'ete-bg', 4.5],
  ['Été : blanc sur bouton', '#FFFFFF', 'ete-accent', 4.5],
  ['Été : accent rose sur blanc', 'ete-pop', '#FFFFFF', 4.5],
  ['Hiver : texte sur fond', 'hiv-text', 'hiv-bg', 4.5],
  ['Hiver : texte secondaire sur carte', 'hiv-muted', 'hiv-surface-2', 4.5],
  ['Hiver : couleur principale sur fond', 'hiv-accent', 'hiv-bg', 4.5],
  ['Hiver : blanc sur bouton', '#FFFFFF', 'hiv-accent', 4.5],
  ['Hiver : accent rose sur blanc', 'hiv-pop', '#FFFFFF', 4.5],
  ['Printemps : texte sur fond', 'pri-text', 'pri-bg', 4.5],
  ['Printemps : texte secondaire sur carte', 'pri-muted', 'pri-surface-2', 4.5],
  ['Printemps : couleur principale sur fond', 'pri-accent', 'pri-bg', 4.5],
  ['Printemps : blanc sur bouton', '#FFFFFF', 'pri-accent', 4.5],
  ['Printemps : accent rose sur blanc', 'pri-pop', '#FFFFFF', 4.5],
];

for (const [label, fg, bg, min] of pairs) {
  test(`contraste : ${label} ≥ ${min}`, () => {
    const a = fg.startsWith('#') ? fg : hex(fg);
    const b = bg.startsWith('#') ? bg : hex(bg);
    const r = ratio(a, b);
    assert.ok(r >= min, `${r.toFixed(2)} < ${min}`);
  });
}
