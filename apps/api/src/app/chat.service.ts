// Messagerie du couple (Phase 3) : les deux partenaires s'écrivent. Envoi sans doublon (identifiant choisi par
// l'appareil), ordre stable (seq), pages de 50, « Lu » quand le partenaire a ouvert la conversation.
// Le téléphone interroge le serveur toutes les quelques secondes ; le temps réel (WebSocket) viendra en accélérateur.
import type { Repo, Clock, Ids } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';

export const MAX_BODY = 4000;
export const PAGE = 50;

export interface ChatMessage { id: string; seq: number; senderId: string; body: string; at: Date }
export interface ChatRepo {
  conversationFor(coupleId: string): Promise<string>;
  /** Insère, ou renvoie le message déjà reçu avec le même identifiant d'appareil. */
  insert(m: { id: string; conversationId: string; senderId: string; clientId: string; body: string; at: Date }): Promise<ChatMessage>;
  latest(conversationId: string, limit: number): Promise<ChatMessage[]>;
  before(conversationId: string, seq: number, limit: number): Promise<ChatMessage[]>;
  after(conversationId: string, seq: number, limit: number): Promise<ChatMessage[]>;
  markRead(conversationId: string, readerId: string, uptoSeq: number, at: Date): Promise<void>;
  /** Plus grand seq de mes messages que le partenaire a lus (0 si aucun). */
  readUpTo(conversationId: string, senderId: string): Promise<number>;
  unreadCount(conversationId: string, readerId: string): Promise<number>;
}

export class ChatService {
  constructor(private d: { repo: Repo; chat: ChatRepo; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean> }) {}

  private async ctx(userId: string) {
    const c = await actorContext(this.d.repo, userId);
    if (!c.coupleId) throw new AppError('no_couple', 409);
    const members = await this.d.repo.activeMembers(c.coupleId);
    const partner = members.find(m => m.userId !== userId) ?? null;
    return { coupleId: c.coupleId, partnerId: partner?.userId ?? null, conversationId: await this.d.chat.conversationFor(c.coupleId) };
  }

  private view(userId: string, m: ChatMessage) {
    return { id: m.id, seq: m.seq, mine: m.senderId === userId, body: m.body, at: m.at.toISOString() };
  }

  async send(userId: string, clientId: string, body: string) {
    const text = body.replace(/\r\n/g, '\n').trim();
    if (!text || text.length > MAX_BODY) throw new AppError('invalid_body');
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const m = await this.d.chat.insert({ id: this.d.ids.next(), conversationId: c.conversationId, senderId: userId, clientId, body: text, at: this.d.clock.now() });
    return this.view(userId, m);
  }

  /** after : nouveaux messages depuis seq ; before : page plus ancienne ; sinon les 50 derniers. */
  async feed(userId: string, q: { after?: number | undefined; before?: number | undefined }) {
    const c = await this.ctx(userId);
    let rows: ChatMessage[]; let hasMore = false;
    if (q.after !== undefined) rows = await this.d.chat.after(c.conversationId, q.after, PAGE * 4);
    else {
      rows = q.before !== undefined ? await this.d.chat.before(c.conversationId, q.before, PAGE + 1) : await this.d.chat.latest(c.conversationId, PAGE + 1);
      hasMore = rows.length > PAGE; if (hasMore) rows = rows.slice(rows.length - PAGE);
    }
    return {
      hasPartner: !!c.partnerId,
      messages: rows.map(m => this.view(userId, m)),
      hasMore,
      partnerReadUpTo: c.partnerId ? await this.d.chat.readUpTo(c.conversationId, userId) : 0,
    };
  }

  async read(userId: string, uptoSeq: number) {
    const c = await this.ctx(userId);
    await this.d.chat.markRead(c.conversationId, userId, uptoSeq, this.d.clock.now());
    return { ok: true };
  }

  async unread(userId: string) {
    const c = await actorContext(this.d.repo, userId);
    if (!c.coupleId) return { unread: 0 };
    return { unread: await this.d.chat.unreadCount(await this.d.chat.conversationFor(c.coupleId), userId) };
  }
}

/** Version en mémoire pour les tests. */
export class MemoryChatRepo implements ChatRepo {
  convs = new Map<string, string>(); msgs: (ChatMessage & { conversationId: string; clientId: string })[] = []; reads = new Map<string, number>(); seq = 0;
  async conversationFor(coupleId: string) { if (!this.convs.has(coupleId)) this.convs.set(coupleId, `conv-${coupleId}`); return this.convs.get(coupleId)!; }
  async insert(m: { id: string; conversationId: string; senderId: string; clientId: string; body: string; at: Date }) {
    const dup = this.msgs.find(x => x.conversationId === m.conversationId && x.senderId === m.senderId && x.clientId === m.clientId);
    if (dup) return dup;
    const row = { ...m, seq: ++this.seq }; this.msgs.push(row); return row;
  }
  private of(c: string) { return this.msgs.filter(m => m.conversationId === c); }
  async latest(c: string, n: number) { return this.of(c).slice(-n); }
  async before(c: string, s: number, n: number) { return this.of(c).filter(m => m.seq < s).slice(-n); }
  async after(c: string, s: number, n: number) { return this.of(c).filter(m => m.seq > s).slice(0, n); }
  async markRead(c: string, reader: string, upto: number) { const k = `${c}|${reader}`; this.reads.set(k, Math.max(this.reads.get(k) ?? 0, upto)); }
  async readUpTo(c: string, sender: string) {
    let best = 0;
    for (const [k, upto] of this.reads) { const [conv, reader] = k.split('|'); if (conv === c && reader !== sender) best = Math.max(best, ...this.of(c).filter(m => m.senderId === sender && m.seq <= upto).map(m => m.seq), 0); }
    return best;
  }
  async unreadCount(c: string, reader: string) { const upto = this.reads.get(`${c}|${reader}`) ?? 0; return this.of(c).filter(m => m.senderId !== reader && m.seq > upto).length; }
}
