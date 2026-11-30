// Certification (D-033, D-034) : le prestataire (ou l'équipe) lit la pièce ; on calcule les empreintes,
// on refuse les doublons, et on n'enregistre la décision qu'une fois la photo supprimée.
import type { Repo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { documentFingerprint, personFingerprint, type DocumentType } from '../core/identity-fingerprint.ts';
import { safeEqual } from '../core/crypto.ts';

/** Ce que renvoie la lecture de la pièce (OCR du prestataire ou saisie de l'équipe). */
export interface DocumentReading { documentType: DocumentType; country: string; number: string; fullName: string; birthDate: string; authentic: boolean }

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/pdf'] as const;

export function checkUpload(mime: string, bytes: number): 'ok' | 'bad_type' | 'too_big' | 'empty' {
  if (bytes <= 0) return 'empty';
  if (!(ACCEPTED_TYPES as readonly string[]).includes(mime)) return 'bad_type';
  return bytes > MAX_UPLOAD_BYTES ? 'too_big' : 'ok';
}

export class IdentityService {
  constructor(private d: { repo: Repo; clock: Clock; secret: string; deleteImage: (ref: string) => Promise<void> }) {}

  async isVerified(userId: string) {
    return (await this.d.repo.verifications()).some(v => v.userId === userId && v.status === 'verified');
  }

  async decide(userId: string, imageRef: string, reading: DocumentReading, checkedBy: 'provider' | 'team') {
    const user = await this.d.repo.getUser(userId);
    if (!user) throw new AppError('not_found', 404);
    // La photo est supprimée AVANT d'enregistrer quoi que ce soit (même en cas de refus).
    await this.d.deleteImage(imageRef);
    const deletedAt = this.d.clock.now();
    const docFp = documentFingerprint(this.d.secret, reading.country, reading.documentType, reading.number);
    const personFp = personFingerprint(this.d.secret, reading.fullName, reading.birthDate, reading.country);
    const all = await this.d.repo.verifications();
    const verifiedOthers = all.filter(v => v.status === 'verified' && v.userId !== userId);
    let status: 'verified' | 'rejected' = 'verified'; let reason: string | null = null;
    if (!reading.authentic) { status = 'rejected'; reason = 'document_not_authentic'; }
    else if (reading.birthDate !== user.birthDate) { status = 'rejected'; reason = 'birth_date_mismatch'; }
    else if (verifiedOthers.some(v => safeEqual(v.documentFingerprint, docFp))) { status = 'rejected'; reason = 'document_already_used'; }
    else if (verifiedOthers.some(v => safeEqual(v.personFingerprint, personFp))) { status = 'rejected'; reason = 'person_already_has_account'; }
    else if (all.some(v => v.userId === userId && v.status === 'verified')) { status = 'rejected'; reason = 'already_verified'; }
    await this.d.repo.insertVerification({ userId, documentType: reading.documentType, documentCountry: reading.country.toUpperCase(), documentFingerprint: docFp, personFingerprint: personFp, checkedBy, status, imageDeletedAt: deletedAt, decidedAt: deletedAt });
    return { status, reason };
  }
}
