// Invitation du partenaire : lien ou QR contenant un jeton aléatoire ; seule son empreinte est stockée.
import { randomToken, sha256, safeEqual } from './crypto.ts';

export const INVITATION_TTL_MS = 7 * 24 * 3600 * 1000;

export function createInvitation(now: Date) {
  const token = randomToken(24);
  return { token, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + INVITATION_TTL_MS) };
}

export function invitationLink(appOrigin: string, token: string): string {
  return `${appOrigin.replace(/\/$/, '')}/rejoindre#${token}`; // le jeton reste dans le fragment : jamais envoyé dans les journaux du serveur web
}

export type InvitationCheck = 'ok' | 'unknown' | 'expired' | 'used' | 'own_invitation' | 'already_in_couple';

export function checkInvitation(
  token: string,
  inv: { tokenHash: Buffer; expiresAt: Date; acceptedAt: Date | null; createdBy: string } | null,
  acceptingUserId: string, acceptingUserHasActiveCouple: boolean, now: Date,
): InvitationCheck {
  if (!inv || !safeEqual(sha256(token), inv.tokenHash)) return 'unknown';
  if (inv.acceptedAt) return 'used';
  if (now.getTime() >= inv.expiresAt.getTime()) return 'expired';
  if (inv.createdBy === acceptingUserId) return 'own_invitation';
  if (acceptingUserHasActiveCouple) return 'already_in_couple';
  return 'ok';
}
