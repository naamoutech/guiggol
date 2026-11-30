/**
 * Règles des codes à usage unique (spéc. P0 v1.1, §15.1) :
 * états non vérifié, code envoyé, vérifié, expiré, trop de tentatives, canal indisponible.
 */

export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_RESEND_DELAY_MS = 60 * 1000;

export interface StoredCode {
  createdAt: Date;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
}

export type CodeCheck =
  | 'valid'
  | 'wrong_code'
  | 'expired'
  | 'too_many_attempts'
  | 'already_used';

/** Évalue une saisie. `matches` = résultat de la comparaison en temps constant du hachage. */
export function checkCode(code: StoredCode, matches: boolean, now: Date): CodeCheck {
  if (code.consumedAt !== null) return 'already_used';
  if (now.getTime() >= code.expiresAt.getTime()) return 'expired';
  if (code.attempts >= CODE_MAX_ATTEMPTS) return 'too_many_attempts';
  return matches ? 'valid' : 'wrong_code';
}

export function canResend(lastSentAt: Date | null, now: Date): boolean {
  return lastSentAt === null || now.getTime() - lastSentAt.getTime() >= CODE_RESEND_DELAY_MS;
}

/** Canaux d'envoi des codes : e-mail, ou WhatsApp pour un numéro de téléphone. Aucun SMS au MVP (décision du 29/11/2026). */
export type CodeDelivery = 'email' | 'whatsapp';
export const deliveryFor = (channel: 'email' | 'phone'): CodeDelivery => (channel === 'email' ? 'email' : 'whatsapp');

/** Plafond mensuel des codes WhatsApp en micro-dollars (10 USD). */
export const OTP_MESSAGE_MONTHLY_CAP_MICROS = 10_000_000;

export function messageBudgetAllows(spentMicros: number, nextCostMicros: number, capMicros = OTP_MESSAGE_MONTHLY_CAP_MICROS): boolean {
  return spentMicros + nextCostMicros <= capMicros;
}
