// Briques cryptographiques du serveur (Node, sans dépendance externe).
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Jeton aléatoire opaque, encodé en base64url (32 octets = 256 bits par défaut). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Empreinte SHA-256 d'un jeton : c'est elle qu'on stocke, jamais le jeton. */
export function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** HMAC-SHA256 (32 octets) avec un secret serveur. */
export function hmac(secret: string, value: string): Buffer {
  if (secret.length < 32) throw new Error('secret trop court (32 caractères minimum)');
  return createHmac('sha256', secret).update(value, 'utf8').digest();
}

/** Comparaison en temps constant (évite de deviner une valeur au chronomètre). */
export function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Code à 6 chiffres, tiré uniformément (zéros initiaux conservés). */
export function sixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}
