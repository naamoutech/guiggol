// Compte (Phases 2 et 5) : quitter l'espace couple (D-024), supprimer son compte (D-023), exporter ses données.
import type { Repo, DataRepo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext } from './access.ts';

export class AccountService {
  constructor(private d: { repo: Repo; data: DataRepo; clock: Clock }) {}

  /** D-024 : chacun garde ce qu'il a créé ; ses partages vers le couple sont révoqués ; l'autre ne voit plus rien de lui. */
  async leaveCouple(userId: string) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('no_couple', 409);
    const now = this.d.clock.now();
    for (const s of await this.d.data.sharesToCouple(coupleId)) if (s.grantedBy === userId && !s.revokedAt) await this.d.data.revokeShare(s.id, now);
    await this.d.data.leaveCouple(userId, now);
    await this.d.data.addEvent({ coupleId, userId: null, type: 'couple.member_left', refId: userId, at: now });
  }

  /** D-023 : la suppression efface aussi ses messages et médias chez le partenaire. Confirmation par mot saisi. */
  async deleteAccount(userId: string, confirmationWord: string, expectedWord: string) {
    if (confirmationWord.trim().toUpperCase() !== expectedWord.toUpperCase()) throw new AppError('confirmation_mismatch');
    const { coupleId } = await actorContext(this.d.repo, userId);
    const now = this.d.clock.now();
    if (coupleId) await this.leaveCouple(userId);
    for (const r of await this.d.data.resourcesOf(userId)) if (!r.deletedAt) await this.d.data.updateResource(r.id, { deletedAt: now });
    await this.d.data.deleteMessagesOf(userId, now);
    await this.d.data.deleteUser(userId, now);
  }

  /** Export lisible (JSON) : profil, canaux, ses souvenirs, ses messages ; rien de ce qui appartient au partenaire. */
  async export(userId: string) {
    const { user, coupleId } = await actorContext(this.d.repo, userId);
    const resources = (await this.d.data.resourcesOf(userId)).filter(r => !r.deletedAt).map(r => ({ id: r.id, kind: r.kind, title: r.title, createdAt: r.createdAt.toISOString(), shared: false }));
    for (const r of resources) r.shared = (await this.d.data.activeShares(r.id)).length > 0;
    let messages: { body: string; at: string }[] = [];
    if (coupleId) {
      const conv = await this.d.data.conversationOf(coupleId);
      messages = (await this.d.data.messagesAfter(conv, 0, 100_000)).filter(m => m.senderId === userId && !m.deletedAt).map(m => ({ body: m.body, at: m.receivedAt.toISOString() }));
    }
    return { format: 'guiggol-export-v1', exportedAt: this.d.clock.now().toISOString(), profile: { name: user.displayName, birthDate: user.birthDate, country: user.country, locale: user.locale }, resources, messages };
  }
}
