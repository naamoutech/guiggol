// Empreintes de la certification (D-033, D-034) : on garde un HMAC de 32 octets, jamais le numéro.
// La normalisation rend l'empreinte stable malgré les accents, la casse, les espaces et l'ordre des noms.
import { hmac } from './crypto.ts';

export type DocumentType = 'national_id' | 'passport' | 'driver_license' | 'residence_permit';

const stripAccents = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '');

export function normalizeDocumentNumber(n: string): string {
  return stripAccents(n).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Nom : sans accents, majuscules, mots triés (prénom et nom peuvent être inversés selon la pièce). */
export function normalizeName(fullName: string): string {
  return stripAccents(fullName).toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
}

function checkCountry(c: string): string {
  const u = c.toUpperCase();
  if (!/^[A-Z]{2}$/.test(u)) throw new Error('code pays ISO à 2 lettres attendu');
  return u;
}

export function documentFingerprint(secret: string, country: string, type: DocumentType, number: string): Buffer {
  const n = normalizeDocumentNumber(number);
  if (n.length < 5) throw new Error('numéro de pièce trop court');
  return hmac(secret, `doc|${checkCountry(country)}|${type}|${n}`);
}

/** Même personne avec une autre pièce : nom normalisé + date de naissance + pays. */
export function personFingerprint(secret: string, fullName: string, birthDate: string, country: string): Buffer {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new Error('date de naissance AAAA-MM-JJ attendue');
  return hmac(secret, `person|${normalizeName(fullName)}|${birthDate}|${checkCountry(country)}`);
}
