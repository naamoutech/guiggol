// Confidentialité des souvenirs et médias (Phase 2, B-15 à B-21) : personnel par défaut, partage explicite
// et révocable, uniquement par le propriétaire, uniquement vers son couple. « Sauvegardé » seulement après vérification serveur.
import type { Repo, DataRepo, Clock, Ids, ResourceRow } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';
import { can } from '../../../../packages/shared/src/access-policy.ts';

export class PrivacyService {
  constructor(private d: { repo: Repo; data: DataRepo; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean> }) {}

  async create(userId: string, kind: 'memory' | 'media', title: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const t = title.trim();
    if (!t || t.length > 200) throw new AppError('invalid_title');
    const r: ResourceRow = { id: this.d.ids.next(), ownerId: userId, kind, title: t, createdAt: this.d.clock.now(), deletedAt: null, version: 1, savedAt: null };
    await this.d.data.insertResource(r);
    return { id: r.id, visibility: 'personal' as const };
  }

  /** Confirmation serveur de l'envoi (taille et empreinte vérifiées) : seul moment où « sauvegardé » devient vrai. */
  async confirmSaved(userId: string, id: string, check: { exists: boolean; sizeMatches: boolean; sha256Matches: boolean }) {
    const r = await this.owned(userId, id);
    if (!check.exists || !check.sizeMatches || !check.sha256Matches) throw new AppError('integrity_check_failed', 422);
    await this.d.data.updateResource(r.id, { savedAt: this.d.clock.now() });
  }

  private async owned(userId: string, id: string) {
    const r = await this.d.data.getResource(id);
    if (!r || r.deletedAt) throw new AppError('not_found', 404);
    if (r.ownerId !== userId) throw new AppError('forbidden', 403);
    return r;
  }

  private async decision(userId: string, action: 'read' | 'share' | 'delete' | 'update', r: ResourceRow) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    const shares = await this.d.data.activeShares(r.id);
    return can({ userId, sessionRevoked: false, activeCoupleId: coupleId }, action, { ownerUserId: r.ownerId, deleted: !!r.deletedAt, activeShareCoupleIds: shares.map(s => s.coupleId) });
  }

  async read(userId: string, id: string) {
    const r = await this.d.data.getResource(id);
    if (!r) throw new AppError('not_found', 404);
    const dec = await this.decision(userId, 'read', r);
    if (!dec.allowed) throw new AppError('not_found', 404); // ne pas révéler l'existence d'un contenu privé
    return { id: r.id, title: r.title, visibility: (await this.d.data.activeShares(r.id)).length ? 'couple' : 'personal', saved: !!r.savedAt };
  }

  async share(userId: string, id: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const r = await this.d.data.getResource(id);
    if (!r) throw new AppError('not_found', 404);
    const dec = await this.decision(userId, 'share', r);
    if (!dec.allowed) throw new AppError(dec.reason, dec.reason === 'owner_has_no_couple' ? 409 : 403);
    const { coupleId } = await actorContext(this.d.repo, userId);
    if ((await this.d.data.activeShares(r.id)).some(s => s.coupleId === coupleId)) return { already: true };
    await this.d.data.insertShare({ id: this.d.ids.next(), resourceId: r.id, coupleId: coupleId!, grantedBy: userId, grantedAt: this.d.clock.now(), revokedAt: null });
    await this.d.data.addEvent({ coupleId: coupleId!, userId: null, type: 'resource.shared', refId: r.id, at: this.d.clock.now() });
    return { already: false };
  }

  async revoke(userId: string, id: string) {
    const r = await this.owned(userId, id);
    const now = this.d.clock.now();
    for (const s of await this.d.data.activeShares(r.id)) {
      await this.d.data.revokeShare(s.id, now);
      await this.d.data.addEvent({ coupleId: s.coupleId, userId: null, type: 'resource.revoked', refId: r.id, at: now });
    }
  }

  /** Modification avec numéro de version : une version périmée est refusée (« Conflit »), jamais écrasée en silence. */
  async rename(userId: string, id: string, title: string, expectedVersion: number) {
    const r = await this.owned(userId, id);
    if (r.version !== expectedVersion) throw new AppError('conflict', 409);
    await this.d.data.updateResource(r.id, { title: title.trim(), version: r.version + 1 });
  }

  async remove(userId: string, id: string) {
    const r = await this.owned(userId, id);
    await this.revoke(userId, id);
    await this.d.data.updateResource(r.id, { deletedAt: this.d.clock.now() });
  }

  /** Ce que voit le partenaire (bouton « Voir comme mon partenaire ») : uniquement ce qui est partagé. */
  async visibleTo(viewerId: string, ownerId: string) {
    const out = [];
    for (const r of await this.d.data.resourcesOf(ownerId)) {
      if (r.deletedAt) continue;
      if ((await this.decision(viewerId, 'read', r)).allowed) out.push(r.id);
    }
    return out;
  }
}
