// Libellés partagés du Cercle d’échange (thèmes, étapes de vie).
import type { WebTexts } from './texts';

export const THEMES = ['communication', 'argent', 'belle_famille', 'enfants', 'distance', 'projets', 'libre'] as const;
export type Theme = typeof THEMES[number];
export const STAGES = ['ensemble', 'fiances', 'maries', 'avec_enfants'] as const;
export type Stage = typeof STAGES[number];

export const themeLabel = (t: WebTexts, x: string) => ({ communication: t.thCommunication, argent: t.thArgent, belle_famille: t.thBelleFamille, enfants: t.thEnfants, distance: t.thDistance, projets: t.thProjets, libre: t.thLibre } as Record<string, string>)[x] ?? x;
export const stageLabel = (t: WebTexts, x: string) => ({ ensemble: t.stEnsemble, fiances: t.stFiances, maries: t.stMaries, avec_enfants: t.stAvecEnfants } as Record<string, string>)[x] ?? x;
