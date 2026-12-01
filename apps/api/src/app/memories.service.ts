// Souvenirs et photos (Phase 2, B-15 à B-19) sur la vraie base et le vrai stockage.
// - Personnel par défaut ; la portée se choisit avant l'envoi (B-17).
// - Partage et retrait par le seul propriétaire, vers son seul couple (B-18) ; le retrait reste possible même
//   quand l'écriture est bloquée (certification en retard) : on peut toujours reprendre ce qu'on a donné.
// - « Sauvegardé » seulement après vérification serveur de la taille, de l'empreinte SHA-256, du vrai type et
//   de l'absence de position GPS (B-16).
// - Toute lecture passe par la politique d'accès ; un contenu non autorisé répond « introuvable » (404).
import crypto from 'node:crypto';
import type { Repo, Clock, Ids } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';
import { can, type Action } from '../../../../packages/shared/src/access-policy.ts';
import type { ObjectStore } from '../infra/storage.ts';
import { MAX_OBJECT_BYTES } from '../infra/storage.ts';
import { PHOTO_TYPES, sniffPhoto, hasLocationMetadata, type PhotoType } from '../core/image.ts';

export interface MediaRow { storageKey: string; mime: PhotoType; size: number; sha256: Buffer; uploadState: 'pending' | 'uploaded' | 'verified' | 'failed'; backupState: 'uploading' | 'saved' | 'failed' | 'deleting' }
export interface MemoryRow { id: string; ownerId: string; title: string; note: string | null; takenOn: string | null; createdAt: Date; deletedAt: Date | null; version: number; media: MediaRow | null; shareCoupleIds: string[] }
export interface NewMemory { id: string; ownerId: string; title: string; note: string | null; takenOn: string | null; createdAt: Date }

export interface MemoriesRepo {
  /** Atomique : souvenir, photo éventuelle et partage éventuel, ou rien. */
  create(m: NewMemory, media: Omit<MediaRow, 'uploadState' | 'backupState'> | null, shareCoupleId: string | null): Promise<void>;
  get(id: string): Promise<MemoryRow | null>;
  listOwn(userId: string): Promise<MemoryRow[]>;
  listSharedTo(coupleId: string, excludeOwner: string): Promise<MemoryRow[]>;
  /** Modification avec version attendue ; false si la version a changé entre-temps. */
  update(id: string, p: { title: string; note: string | null; takenOn: string | null }, expectedVersion: number): Promise<boolean>;
  share(id: string, coupleId: string, by: string): Promise<boolean>;
  revokeAll(id: string, by: string, at: Date): Promise<string[]>;
  setMediaState(id: string, state: 'verified' | 'failed', at: Date): Promise<void>;
  softDelete(id: string, at: Date): Promise<void>;
  usage(userId: string): Promise<number>;
  pendingPurges(limit: number): Promise<{ storageKey: string }[]>;
  markPurged(storageKey: string, at: Date): Promise<void>;
  event(coupleId: string, type: string, resourceId: string): Promise<void>;
}

export const LIMITS = { photoBytes: MAX_OBJECT_BYTES, quotaBytes: 1024 * 1024 * 1024, uploadTtl: 900, viewTtl: 300 } as const;

export type Visibility = 'personal' | 'couple';
export interface MemoryDto {
  id: string; mine: boolean; title: string; note: string | null; takenOn: string | null; createdAt: string; version: number;
  visibility: Visibility; state: 'saved' | 'pending' | 'failed'; photo: { type: string; size: number } | null;
}

export class MemoriesService {
  constructor(private d: { repo: Repo; memories: MemoriesRepo; store: ObjectStore; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean>; audit?: boolean }) {}

  private dto(r: MemoryRow, viewer: string, coupleId: string | null): MemoryDto {
    const m = r.media;
    const state = !m ? 'saved' : m.backupState === 'saved' ? 'saved' : m.uploadState === 'failed' || m.backupState === 'failed' ? 'failed' : 'pending';
    return {
      id: r.id, mine: r.ownerId === viewer, title: r.title, note: r.note, takenOn: r.takenOn, createdAt: r.createdAt.toISOString(), version: r.version,
      visibility: r.shareCoupleIds.length ? 'couple' : 'personal',
      state, photo: m ? { type: m.mime, size: m.size } : null,
    };
  }

  private async decide(userId: string, action: Action, r: MemoryRow | null) {
    if (!r) return { allowed: false as const, coupleId: null };
    const { coupleId } = await actorContext(this.d.repo, userId);
    const dec = can({ userId, sessionRevoked: false, activeCoupleId: coupleId }, action, { ownerUserId: r.ownerId, deleted: !!r.deletedAt, activeShareCoupleIds: r.shareCoupleIds });
    return { ...dec, coupleId };
  }

  /** Charge un souvenir pour le propriétaire seulement ; sinon « introuvable » (on ne révèle pas son existence). */
  private async owned(userId: string, id: string) {
    const r = await this.d.memories.get(id);
    if (!r || r.deletedAt || r.ownerId !== userId) throw new AppError('not_found', 404);
    return r;
  }

  private clean(title: string, note?: string | null) {
    const t = title.trim(), n = note?.trim() || null;
    if (!t || t.length > 200) throw new AppError('invalid_title');
    if (n && n.length > 2000) throw new AppError('invalid_note');
    return { t, n };
  }

  async list(userId: string) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    const own = await this.d.memories.listOwn(userId);
    const shared = coupleId ? await this.d.memories.listSharedTo(coupleId, userId) : [];
    const items = [...own, ...shared].filter(r => !r.deletedAt).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { items: items.map(r => this.dto(r, userId, coupleId)), usage: { bytes: await this.d.memories.usage(userId), quota: LIMITS.quotaBytes } };
  }

  async create(userId: string, input: { title: string; note?: string | undefined; takenOn?: string | undefined; visibility: Visibility; photo?: { type: string; size: number; sha256: string } | undefined }) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const { t, n } = this.clean(input.title, input.note);
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (input.visibility === 'couple' && !coupleId) throw new AppError('owner_has_no_couple', 409);
    const id = this.d.ids.next();
    let media: Omit<MediaRow, 'uploadState' | 'backupState'> | null = null;
    if (input.photo) {
      const p = input.photo;
      if (!PHOTO_TYPES.includes(p.type as PhotoType)) throw new AppError('unsupported_type', 415);
      if (!Number.isInteger(p.size) || p.size <= 0 || p.size > LIMITS.photoBytes) throw new AppError('too_large', 413);
      if (!/^[0-9a-f]{64}$/.test(p.sha256)) throw new AppError('invalid_sha256');
      if ((await this.d.memories.usage(userId)) + p.size > LIMITS.quotaBytes) throw new AppError('quota_exceeded', 409);
      media = { storageKey: `m/${userId}/${id}`, mime: p.type as PhotoType, size: p.size, sha256: Buffer.from(p.sha256, 'hex') };
    }
    await this.d.memories.create({ id, ownerId: userId, title: t, note: n, takenOn: input.takenOn ?? null, createdAt: this.d.clock.now() }, media, input.visibility === 'couple' ? coupleId : null);
    if (input.visibility === 'couple' && coupleId) await this.d.memories.event(coupleId, 'resource.shared', id);
    await this.d.repo.audit({ actorId: userId, action: 'memory.created', resourceId: id, meta: { photo: !!media, shared: input.visibility === 'couple' } });
    return { id, upload: media ? await this.uploadTarget(media) : null };
  }

  private async uploadTarget(m: { storageKey: string; mime: string }) {
    const p = await this.d.store.presignPut(m.storageKey, m.mime, LIMITS.uploadTtl);
    return { url: p.url, method: 'PUT' as const, headers: p.headers, expiresIn: LIMITS.uploadTtl };
  }

  /** Nouvelle URL d'envoi (reprise après une coupure) tant que la photo n'est pas sauvegardée. */
  async resumeUpload(userId: string, id: string) {
    const r = await this.owned(userId, id);
    if (!r.media || r.media.backupState === 'saved') throw new AppError('nothing_to_upload', 409);
    return { upload: await this.uploadTarget(r.media) };
  }

  /** Vérification serveur de l'envoi : seul moment où « Sauvegardé » devient vrai. */
  async complete(userId: string, id: string) {
    const r = await this.owned(userId, id);
    const m = r.media;
    if (!m) throw new AppError('nothing_to_upload', 409);
    if (m.backupState === 'saved') return { state: 'saved' as const };
    const head = await this.d.store.head(m.storageKey);
    if (!head) throw new AppError('upload_missing', 409); // pas encore reçu : l'appli peut renvoyer
    const fail = async (code: string) => {
      await this.d.memories.setMediaState(id, 'failed', this.d.clock.now());
      await this.d.store.delete(m.storageKey).catch(() => undefined);
      await this.d.repo.audit({ actorId: userId, action: 'memory.upload_rejected', resourceId: id, meta: { reason: code } });
      throw new AppError(code, 422);
    };
    if (head.size !== m.size) return fail('integrity_check_failed');
    const data = await this.d.store.read(m.storageKey);
    if (!data || data.length !== m.size || !crypto.createHash('sha256').update(data).digest().equals(m.sha256)) return fail('integrity_check_failed');
    if (sniffPhoto(data) !== m.mime) return fail('unsupported_type');
    if (hasLocationMetadata(data, m.mime)) return fail('location_metadata');
    await this.d.memories.setMediaState(id, 'verified', this.d.clock.now());
    return { state: 'saved' as const };
  }

  /** Lien de lecture de quelques minutes, seulement si la politique d'accès l'autorise. */
  async photoUrl(userId: string, id: string) {
    const r = await this.d.memories.get(id);
    const dec = await this.decide(userId, 'download', r);
    if (!dec.allowed || !r?.media || r.media.backupState !== 'saved') throw new AppError('not_found', 404);
    return this.d.store.presignGet(r.media.storageKey, LIMITS.viewTtl);
  }

  async get(userId: string, id: string) {
    const r = await this.d.memories.get(id);
    const dec = await this.decide(userId, 'read', r);
    if (!dec.allowed || !r) throw new AppError('not_found', 404);
    return this.dto(r, userId, dec.coupleId);
  }

  async update(userId: string, id: string, p: { title: string; note?: string | undefined; takenOn?: string | undefined; version: number }) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const r = await this.owned(userId, id);
    const { t, n } = this.clean(p.title, p.note);
    if (r.version !== p.version || !(await this.d.memories.update(id, { title: t, note: n, takenOn: p.takenOn ?? null }, p.version))) throw new AppError('conflict', 409);
    return { version: p.version + 1 };
  }

  async share(userId: string, id: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const r = await this.owned(userId, id);
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('owner_has_no_couple', 409);
    if (r.media && r.media.backupState !== 'saved') throw new AppError('not_saved_yet', 409);
    const created = await this.d.memories.share(id, coupleId, userId);
    if (created) {
      await this.d.memories.event(coupleId, 'resource.shared', id);
      await this.d.repo.audit({ actorId: userId, action: 'memory.shared', resourceId: id });
    }
    return { visibility: 'couple' as const };
  }

  async revoke(userId: string, id: string) {
    await this.owned(userId, id);
    for (const c of await this.d.memories.revokeAll(id, userId, this.d.clock.now())) await this.d.memories.event(c, 'resource.revoked', id);
    await this.d.repo.audit({ actorId: userId, action: 'memory.revoked', resourceId: id });
    return { visibility: 'personal' as const };
  }

  async remove(userId: string, id: string) {
    const r = await this.owned(userId, id);
    const shared = [...r.shareCoupleIds];
    await this.d.memories.softDelete(id, this.d.clock.now()); // la base révoque les partages et marque la photo « en effacement »
    for (const c of shared) await this.d.memories.event(c, 'resource.deleted', id);
    await this.d.repo.audit({ actorId: userId, action: 'memory.deleted', resourceId: id });
    await this.purge(20).catch(() => undefined); // effacement immédiat de l'objet ; sinon repris par la purge horaire
    return { ok: true };
  }

  /** « Voir comme mon partenaire » : mes souvenirs tels que mon partenaire les voit, calculés par la même politique. */
  async partnerView(userId: string) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) return { partner: false, items: [] as MemoryDto[] };
    const partnerId = (await this.d.repo.activeMembers(coupleId)).find(m => m.userId !== userId)?.userId;
    if (!partnerId) return { partner: false, items: [] as MemoryDto[] };
    const items: MemoryDto[] = [];
    for (const r of await this.d.memories.listOwn(userId)) {
      if (r.deletedAt) continue;
      const dec = can({ userId: partnerId, sessionRevoked: false, activeCoupleId: coupleId }, 'read', { ownerUserId: r.ownerId, deleted: false, activeShareCoupleIds: r.shareCoupleIds });
      if (dec.allowed) items.push(this.dto(r, partnerId, coupleId));
    }
    return { partner: true, items };
  }

  /** Efface du stockage les photos supprimées (immédiatement, puis toutes les heures en cas d'échec). */
  async purge(limit = 100) {
    let n = 0;
    for (const p of await this.d.memories.pendingPurges(limit)) {
      await this.d.store.delete(p.storageKey);
      await this.d.memories.markPurged(p.storageKey, this.d.clock.now());
      n++;
    }
    return n;
  }
}
