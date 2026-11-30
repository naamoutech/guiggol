// Signaler un message (Phase 6) : seule la personne qui voit le message peut le signaler ;
// elle transmet elle-même un extrait (500 caractères au plus). Danger : orientation vers une aide immédiate.
import type { Repo, DataRepo, AdminRepo, Clock, Ids, ReportRow } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext } from './access.ts';

export const EXCERPT_MAX = 500;

export class ReportService {
  constructor(private d: { repo: Repo; data: DataRepo; admin: AdminRepo; clock: Clock; ids: Ids }) {}

  async report(userId: string, messageId: string, reason: ReportRow['reason']) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    const m = await this.d.data.getMessage(messageId);
    const conv = coupleId ? await this.d.data.conversationOf(coupleId) : null;
    if (!m || m.deletedAt || m.conversationId !== conv) throw new AppError('not_found', 404);
    if (m.senderId === userId) throw new AppError('own_message');
    if (await this.d.admin.reportFor(userId, messageId)) return { duplicate: true, help: reason === 'danger' };
    await this.d.admin.insertReport({ id: this.d.ids.next(), reporterId: userId, reportedUserId: m.senderId, messageId, reason, excerpt: m.body.slice(0, EXCERPT_MAX), createdAt: this.d.clock.now(), status: 'open', decidedBy: null, decidedAt: null });
    return { duplicate: false, help: reason === 'danger' };
  }
}
