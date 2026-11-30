// Codes à usage unique : générés au hasard, stockés hachés (HMAC lié au canal et à l'usage),
// vérifiés en temps constant. Les règles d'état (10 min, 5 essais) sont dans packages/shared.
import { hmac, safeEqual, sixDigitCode } from './crypto.ts';

export type CodePurpose = 'signup' | 'login' | 'recovery' | 'channel_change';

export function issueCode(secret: string, channelValue: string, purpose: CodePurpose): { code: string; codeHash: Buffer } {
  const code = sixDigitCode();
  return { code, codeHash: hashCode(secret, channelValue, purpose, code) };
}

export function hashCode(secret: string, channelValue: string, purpose: CodePurpose, code: string): Buffer {
  return hmac(secret, `${purpose}|${channelValue}|${code}`);
}

/** Compare une saisie au hachage stocké ; refuse tout ce qui n'est pas 6 chiffres. */
export function codeMatches(secret: string, channelValue: string, purpose: CodePurpose, input: string, stored: Buffer): boolean {
  const clean = input.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  return safeEqual(hashCode(secret, channelValue, purpose, clean), stored);
}
