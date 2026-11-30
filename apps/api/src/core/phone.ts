// Normalisation minimale des numéros au format E.164 pour le pilote (Guinée, France).
// En Phase 1 complète, libphonenumber-js remplacera ces règles pour tous les pays.
export type PilotCountry = 'GN' | 'FR';

export function toE164(input: string, defaultCountry: PilotCountry): string | null {
  let s = input.trim().replace(/[\s.\-()]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!s.startsWith('+')) {
    if (defaultCountry === 'GN' && /^6\d{8}$/.test(s)) s = '+224' + s;          // mobile guinéen : 9 chiffres commençant par 6
    else if (defaultCountry === 'FR' && /^0[1-9]\d{8}$/.test(s)) s = '+33' + s.slice(1);
    else return null;
  }
  if (s.startsWith('+224') && !/^\+2246\d{8}$/.test(s)) return null;
  if (s.startsWith('+33') && !/^\+33[1-9]\d{8}$/.test(s)) return null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
