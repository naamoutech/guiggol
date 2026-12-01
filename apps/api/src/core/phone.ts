// Normalisation minimale des numéros au format E.164. Tous les pays : format international (+…) ;
// format national accepté seulement pour la Guinée et la France. libphonenumber-js le fera pour tous plus tard.
import type { CountryCode } from '../../../../packages/shared/src/countries.ts';
export type PilotCountry = CountryCode;

export function toE164(input: string, defaultCountry: string): string | null {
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
