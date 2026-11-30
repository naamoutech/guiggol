// Messagerie du couple (Phase 3, B-23 à B-28) : envoi idempotent, ordre stable, pagination par curseur,
// accusés livré / lu (lu désactivable), synchronisation par événements. Le temps réel n'est qu'un accélérateur.
import type { Repo, DataRepo, Clock, Ids, MessageRow } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';

export const MAX_BODY = 10_000;
export const PAGE = 50;

export class MessagingService {
  constructor(private d: { repo: Repo; data: DataRepo; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean>; publish?: (coupleId: string, event: { type: string; seq: number }) => void }) {}

  private async ctx(userId: string) {
    const c = await actorContext(this.d.repo, userId);
    if (!c.coupleId) throw new AppError('no_couple', 409);
    return { ...c, coupleId: c.coupleId, conversationId: await this.d.data.conversationOf(c.coupleId) };
  }

  /** Renvoyer le même client_message_id après une coupure ne crée jamais de doublon. */
  async send(userId: string, clientMessageId: string, body: string) {
    if (!/^[0-9a-f-]{36}$/i.test(clientMessageId)) throw new AppError('invalid_client_id');
    const text = body.trim();
    if (!text || text.length > MAX_BODY) throw new AppError('invalid_body');
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    const existing = await this.d.data.messageByClientId(c.conversationId, userId, clientMessageId);
    if (existing) return { message: existing, duplicate: true };
    const msg = await this.d.data.insertMessage({ id: this.d.ids.next(), conversationId: c.conversationId, senderId: userId, clientMessageId, body: text, receivedAt: this.d.clock.now(), deletedAt: null });
    const ev = await this.d.data.addEvent({ coupleId: c.coupleId, userId: null, type: 'message.created', refId: msg.id, at: this.d.clock.now() });
    this.d.publish?.(c.coupleId, { type: ev.type, seq: ev.seq });
    return { message: msg, duplicate: false };
  }

  async history(userId: string, beforeSeq: number | null, limit = PAGE) {
    const c = await this.ctx(userId);
    const lim = Math.min(Math.max(1, limit), PAGE);
    const rows = beforeSeq === null ? await this.d.data.messagesBefore(c.conversationId, Number.MAX_SAFE_INTEGER, lim) : await this.d.data.messagesBefore(c.conversationId, beforeSeq, lim);
    return { messages: rows.filter(m => !m.deletedAt), nextBefore: rows.length === lim ? rows[0]!.seq : null };
  }

  async markDelivered(userId: string, messageId: string) { return this.receipt(userId, messageId, 'delivered'); }
  async markRead(userId: string, messageId: string) { return this.receipt(userId, messageId, 'read'); }

  private async receipt(userId: string, messageId: string, kind: 'delivered' | 'read') {
    const c = await this.ctx(userId);
    const m = await this.d.data.getMessage(messageId);
    if (!m || m.conversationId !== c.conversationId) throw new AppError('not_found', 404);
    if (m.senderId === userId) throw new AppError('own_message');
    const now = this.d.clock.now();
    const r = (await this.d.data.receipt(messageId, userId)) ?? { messageId, userId, deliveredAt: null, readAt: null };
    if (kind === 'delivered') r.deliveredAt ??= now;
    else {
      if (!(await this.d.data.prefs(userId)).readReceipts) return { shown: false }; // « lu » désactivé : rien n'est envoyé à l'autre
      r.deliveredAt ??= now; r.readAt ??= now;
    }
    await this.d.data.upsertReceipt(r);
    await this.d.data.addEvent({ coupleId: c.coupleId, userId: m.senderId, type: `message.${kind}`, refId: messageId, at: now });
    return { shown: true };
  }

  /** État vu par l'expéditeur : envoyé, livré, lu. */
  async statusFor(senderId: string, msg: MessageRow): Promise<'sent' | 'delivered' | 'read'> {
    const c = await this.ctx(senderId);
    const members = await this.d.repo.activeMembers(c.coupleId);
    const partner = members.find(m => m.userId !== senderId);
    if (!partner) return 'sent';
    const r = await this.d.data.receipt(msg.id, partner.userId);
    return r?.readAt ? 'read' : r?.deliveredAt ? 'delivered' : 'sent';
  }

  /** Rattrapage après reconnexion : tous les événements après le curseur, visibles par cet utilisateur. */
  async sync(userId: string, afterSeq: number, limit = 200) {
    const c = await this.ctx(userId);
    const events = await this.d.data.eventsAfter(c.coupleId, userId, afterSeq, limit);
    return { events, cursor: events.length ? events[events.length - 1]!.seq : afterSeq };
  }
}
