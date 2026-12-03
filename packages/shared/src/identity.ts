// Certification du profil : un seul compte par personne (D-033, D-034, docs/verification-identite.md).
// D-034 : photo de la pièce seule, sans selfie ; la photo est supprimée après la décision.
// La base de données applique les mêmes règles (migration 0002) ; ce module sert à l'interface.

export const VERIFY_DAYS = 10;
const DAY_MS = 86_400_000;

/** Qui a vérifié la pièce : lecture automatique par le prestataire, ou l'équipe. */
export type CheckedBy = 'provider' | 'team';

export function verificationDueAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + VERIFY_DAYS * DAY_MS);
}

/** Jours restants, arrondis au jour supérieur ; 0 quand le délai est passé. */
export function verificationDaysLeft(createdAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((verificationDueAt(createdAt).getTime() - now.getTime()) / DAY_MS));
}

/** Écrire et rejoindre un couple : autorisé si certifié, ou tant que le délai court. */
export function canWriteOrJoin(verified: boolean, createdAt: Date, now: Date): boolean {
  return verified || now.getTime() <= verificationDueAt(createdAt).getTime();
}

/** Essai gratuit de l'abonnement Pro, compté depuis la création du compte (« Notre abonnement », D-053). */
import { TRIAL_DAYS } from './subscription.ts';
export { TRIAL_DAYS };

/** Avatars : un signe astrologique au choix (D-056). Sans choix : avatar Homme ou Femme selon le genre. */
export const AVATARS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'] as const;
/** 50 avatars visages (face-01 à face-50), images dans apps/web/public/avatars (D-057). */
export const FACE_AVATARS = Array.from({ length: 50 }, (_, i) => `face-${String(i + 1).padStart(2, '0')}`);
export const ALL_AVATARS: readonly string[] = [...AVATARS, ...FACE_AVATARS];
/** Genre d'un visage : numéros impairs = hommes, pairs = femmes (planche d'origine) ; null pour un signe. */
export const faceGender = (avatar: string | null | undefined): 'male' | 'female' | null => {
  const m = /^face-(\d{2})$/.exec(avatar ?? ''); return m ? (Number(m[1]) % 2 ? 'male' : 'female') : null;
};
/** Un visage doit correspondre au genre choisi (D-062). */
export const avatarFitsGender = (avatar: string | null | undefined, gender: string | null | undefined) => { const g = faceGender(avatar); return !g || !gender || g === gender; };
export type Avatar = typeof AVATARS[number];

/** Essai du couple : un seul essai partagé, compté depuis le plus ancien des deux comptes (D-068). */
export function coupleTrial(createdAts: Date[], now: Date) {
  const start = new Date(Math.min(...createdAts.map(d => d.getTime())));
  const endsAt = new Date(start.getTime() + TRIAL_DAYS * 86400_000);
  return { startedAt: start.toISOString(), endsAt: endsAt.toISOString(), days: TRIAL_DAYS, serverNow: now.toISOString() };
}
