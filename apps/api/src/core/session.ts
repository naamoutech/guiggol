// Sessions serveur opaques (décisions L3 / D-7) : le navigateur garde un cookie __Host- illisible
// par JavaScript ; la base garde seulement l'empreinte du jeton.
import { randomToken, sha256, safeEqual } from './crypto.ts';

export const SESSION_MAX_MS = 90 * 24 * 3600 * 1000;     // 90 jours maximum (contrainte en base)
export const OFFLINE_WINDOW_MS = 30 * 24 * 3600 * 1000;  // ouverture hors ligne : 30 jours (D-6, à confirmer)
export const SESSION_COOKIE = '__Host-guiggol_session';

export interface NewSession { token: string; tokenHash: Buffer; createdAt: Date; expiresAt: Date }
export interface StoredSession { tokenHash: Buffer; expiresAt: Date; revokedAt: Date | null }

export function createSession(now: Date): NewSession {
  const token = randomToken(32);
  return { token, tokenHash: sha256(token), createdAt: now, expiresAt: new Date(now.getTime() + SESSION_MAX_MS) };
}

export type SessionCheck = 'valid' | 'unknown' | 'revoked' | 'expired';

/** Vérifie le jeton présenté contre la ligne trouvée par son empreinte. */
export function checkSession(presentedToken: string, row: StoredSession | null, now: Date): SessionCheck {
  if (!row || !safeEqual(sha256(presentedToken), row.tokenHash)) return 'unknown';
  if (row.revokedAt) return 'revoked';
  if (now.getTime() >= row.expiresAt.getTime()) return 'expired';
  return 'valid';
}

/** En-tête Set-Cookie : __Host- impose Secure, Path=/ et aucun Domain. */
export function sessionCookie(token: string, maxAgeMs = SESSION_MAX_MS): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** Lit le jeton de session dans l'en-tête Cookie. */
export function readSessionToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE) { const t = v.join('='); return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null; }
  }
  return null;
}

/** Marqueur local non secret qui autorise l'ouverture hors ligne du cache (le cookie n'est pas lisible). */
export function offlineMarker(userId: string, now: Date): { userId: string; trustedUntil: string } {
  return { userId, trustedUntil: new Date(now.getTime() + OFFLINE_WINDOW_MS).toISOString() };
}
