// Cercle conseil (docs/cercle-conseil.md) : échanges entre couples, jamais en tête-à-tête.

export type Theme = 'communication' | 'argent' | 'belle_famille' | 'enfants' | 'distance' | 'projets' | 'libre';
export const THEMES: readonly Theme[] = ['communication', 'argent', 'belle_famille', 'enfants', 'distance', 'projets', 'libre'];
export type LifeStage = 'fiances' | 'maries' | 'avec_enfants' | 'ensemble';

export interface CercleCouple { coupleId: string; members: readonly string[]; consents: ReadonlySet<string>; allCertified: boolean; banned: ReadonlySet<string>; locale: string; stage: LifeStage }

/** Règle 1 : les deux partenaires disent oui, tous deux certifiés ; un retrait de l'un ferme le Cercle pour le couple. */
export function cercleOpen(c: CercleCouple): boolean {
  return c.members.length === 2 && c.allCertified && c.members.every(m => c.consents.has(m));
}

export type GroupCheck = { ok: true; readers: string[] } | { ok: false; reason: 'too_few' | 'no_full_couple' | 'couple_closed' | 'banned_member' | 'not_member' | 'duplicate' };

/**
 * Règle 2 : au moins 3 personnes et au moins un couple complet ; règle 3 : chaque partenaire des couples présents lit tout.
 * `writers` = personnes qui écrivent ; `couples` = couples d'où elles viennent.
 */
export function checkGroup(writers: readonly string[], couples: readonly CercleCouple[]): GroupCheck {
  if (new Set(writers).size !== writers.length) return { ok: false, reason: 'duplicate' };
  const coupleOf = new Map<string, CercleCouple>();
  for (const c of couples) for (const m of c.members) coupleOf.set(m, c);
  for (const w of writers) if (!coupleOf.has(w)) return { ok: false, reason: 'not_member' };
  const present = [...new Set(writers.map(w => coupleOf.get(w)!))];
  if (present.some(c => !cercleOpen(c))) return { ok: false, reason: 'couple_closed' };
  if (writers.some(w => coupleOf.get(w)!.banned.has(w))) return { ok: false, reason: 'banned_member' };
  const readers = present.flatMap(c => [...c.members]);
  if (readers.length < 3) return { ok: false, reason: 'too_few' };
  if (!present.some(c => c.members.every(m => writers.includes(m)))) return { ok: false, reason: 'no_full_couple' };
  return { ok: true, readers };
}

/** Règle 6 : mise en relation par langue, thème et étape de vie ; jamais la photo ni le physique. */
export function matchScore(a: Pick<CercleCouple, 'locale' | 'stage'>, b: Pick<CercleCouple, 'locale' | 'stage'>, themeA: Theme, themeB: Theme): number {
  if (a.locale !== b.locale) return 0;
  return 1 + (themeA === themeB ? 2 : 0) + (a.stage === b.stage ? 1 : 0);
}

/** Règle 5 : 1er écart = rappel des règles ; 2 signalements confirmés = perte d'accès au Cercle. */
export const STRIKES_TO_BAN = 2;
export function sanction(upheldReports: number): 'none' | 'reminder' | 'banned' {
  return upheldReports >= STRIKES_TO_BAN ? 'banned' : upheldReports === 1 ? 'reminder' : 'none';
}
