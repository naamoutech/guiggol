// Messagerie du couple (Phase 3) : texte et messages vocaux. Envoi sans doublon (identifiant choisi par
// l'appareil), ordre stable (seq), pages de 50, « Lu » quand le partenaire a ouvert la conversation.
// Vocal (D-047) : le téléphone envoie l'audio directement au stockage privé ; le serveur vérifie taille et
// empreinte avant de le montrer au partenaire. Lecture par lien de quelques minutes, jamais public.
import crypto from 'node:crypto';
import type { Repo, Clock, Ids } from './ports.ts';
import type { Notify } from './push.service.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';
import type { ObjectStore } from '../infra/storage.ts';

export const MAX_BODY = 4000;
export const PAGE = 50;
export const VOICE_MIMES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'] as const;
export const VOICE_MAX_BYTES = 3_000_000;
export const VOICE_MAX_MS = 180_000;

export interface VoiceInfo { storageKey: string; mime: string; size: number; durationMs: number; sha256: Buffer; ready: boolean }
export interface ChatMessage { id: string; seq: number; senderId: string; kind: 'text' | 'voice'; body: string | null; at: Date; voice: VoiceInfo | null }
export interface ChatRepo {
  conversationFor(coupleId: string): Promise<string>;
  /** Insère, ou renvoie le message déjà reçu avec le même identifiant d'appareil. */
  insert(m: { id: string; conversationId: string; senderId: string; clientId: string; body: string; at: Date }): Promise<ChatMessage>;
  insertVoice(m: { id: string; conversationId: string; senderId: string; clientId: string; at: Date; voice: Omit<VoiceInfo, 'ready'> }): Promise<ChatMessage>;
  get(id: string): Promise<(ChatMessage & { conversationId: string }) | null>;
  markVoiceReady(id: string, at: Date): Promise<void>;
  /** Pour viewerId : les vocaux pas encore vérifiés ne sont visibles que de leur auteur. */
  latest(conversationId: string, viewerId: string, limit: number): Promise<ChatMessage[]>;
  before(conversationId: string, viewerId: string, seq: number, limit: number): Promise<ChatMessage[]>;
  after(conversationId: string, viewerId: string, seq: number, limit: number): Promise<ChatMessage[]>;
  markRead(conversationId: string, readerId: string, uptoSeq: number, at: Date): Promise<void>;
  readUpTo(conversationId: string, senderId: string): Promise<number>;
  unreadCount(conversationId: string, readerId: string): Promise<number>;
  pendingVoicePurges(limit: number): Promise<string[]>;
  deleteOwn(c: string, id: string, senderId: string, at: Date): Promise<boolean>;
  clear(c: string, before: Date, by: string, at: Date): Promise<number>;
  clearedInfo(c: string): Promise<{ at: Date; by: string } | null>;
  recentlyDeleted(c: string, since: Date): Promise<string[]>;
  archive(c: string): Promise<{ at: Date; kind: string; body: string | null; senderId: string; durationMs: number | null }[]>;
  hardDelete(olderThan: Date): Promise<number>;
  markVoicePurged(storageKey: string, at: Date): Promise<void>;
}

const UPLOAD_TTL = 300, LISTEN_TTL = 600, DAY = 86400_000;
export const CLEAR_PERIODS = [0, 30, 90, 365] as const;

export class ChatService {
  constructor(private d: { repo: Repo; chat: ChatRepo; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean>; store?: ObjectStore; readReceipts?: (userId: string) => Promise<boolean>; notify?: Notify }) {}

  private async ctx(userId: string) {
    const c = await actorContext(this.d.repo, userId);
    if (!c.coupleId) throw new AppError('no_couple', 409);
    const members = await this.d.repo.activeMembers(c.coupleId);
    const partner = members.find(m => m.userId !== userId) ?? null;
    return { coupleId: c.coupleId, partnerId: partner?.userId ?? null, conversationId: await this.d.chat.conversationFor(c.coupleId) };
  }

  /** « Lu » réciproque : visible seulement si les deux l'ont laissé activé. */
  private async receipts(userId: string, partnerId: string) {
    if (!this.d.readReceipts) return true;
    return (await this.d.readReceipts(userId)) && (await this.d.readReceipts(partnerId));
  }

  private view(userId: string, m: ChatMessage) {
    return {
      id: m.id, seq: m.seq, mine: m.senderId === userId, kind: m.kind, body: m.body ?? '', at: m.at.toISOString(),
      ...(m.voice ? { voice: { durationMs: m.voice.durationMs, ready: m.voice.ready } } : {}),
    };
  }

  async send(userId: string, clientId: string, body: string) {
    const text = body.replace(/\r\n/g, '\n').trim();
    if (!text || text.length > MAX_BODY) throw new AppError('invalid_body');
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const newId = this.d.ids.next();
    const m = await this.d.chat.insert({ id: newId, conversationId: c.conversationId, senderId: userId, clientId, body: text, at: this.d.clock.now() });
    if (m.id === newId) void this.d.notify?.(c.partnerId, 'message', userId, text, '/messages');
    return this.view(userId, m);
  }

  /** Vocal, étape 1 : le message est créé (invisible du partenaire) et une adresse d'envoi direct est donnée. */
  async startVoice(userId: string, input: { clientId: string; mime: string; size: number; sha256: string; durationMs: number }) {
    if (!this.d.store) throw new AppError('voice_unavailable', 503);
    if (!(VOICE_MIMES as readonly string[]).includes(input.mime)) throw new AppError('invalid_mime');
    if (input.size < 1 || input.size > VOICE_MAX_BYTES) throw new AppError('voice_too_big');
    if (input.durationMs < 300 || input.durationMs > VOICE_MAX_MS) throw new AppError('invalid_duration');
    if (!/^[0-9a-f]{64}$/.test(input.sha256)) throw new AppError('invalid_sha256');
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const id = this.d.ids.next();
    const m = await this.d.chat.insertVoice({ id, conversationId: c.conversationId, senderId: userId, clientId: input.clientId, at: this.d.clock.now(),
      voice: { storageKey: `v/${c.coupleId}/${id}`, mime: input.mime, size: input.size, durationMs: input.durationMs, sha256: Buffer.from(input.sha256, 'hex') } });
    const upload = m.voice && !m.voice.ready ? await this.d.store.presignPut(m.voice.storageKey, m.voice.mime, UPLOAD_TTL) : null;
    return { message: this.view(userId, m), upload: upload ? { method: 'PUT', ...upload } : null };
  }

  /** Vocal, étape 2 : le fichier reçu est vérifié (taille, empreinte) ; il devient visible du partenaire. */
  async completeVoice(userId: string, id: string) {
    const c = await this.ctx(userId);
    const m = await this.d.chat.get(id);
    if (!m || m.conversationId !== c.conversationId || m.senderId !== userId || !m.voice) throw new AppError('not_found', 404);
    if (m.voice.ready) return this.view(userId, m);
    const data = await this.d.store!.read(m.voice.storageKey);
    if (!data || data.length !== m.voice.size || !crypto.createHash('sha256').update(data).digest().equals(m.voice.sha256)) {
      await this.d.store!.delete(m.voice.storageKey).catch(() => undefined);
      throw new AppError('integrity_check_failed', 422);
    }
    await this.d.chat.markVoiceReady(id, this.d.clock.now());
    if (c.partnerId) void this.d.notify?.(c.partnerId, 'voice', userId, undefined, '/messages');
    return this.view(userId, { ...m, voice: { ...m.voice, ready: true } });
  }

  /** Lien d'écoute de quelques minutes, seulement pour les deux membres du couple. */
  async voiceUrl(userId: string, id: string) {
    const c = await this.ctx(userId);
    const m = await this.d.chat.get(id);
    if (!m || m.conversationId !== c.conversationId || !m.voice || (!m.voice.ready && m.senderId !== userId)) throw new AppError('not_found', 404);
    return this.d.store!.presignGet(m.voice.storageKey, LISTEN_TTL);
  }

  /** after : nouveaux messages depuis seq ; before : page plus ancienne ; sinon les 50 derniers. */
  async feed(userId: string, q: { after?: number | undefined; before?: number | undefined }) {
    const c = await this.ctx(userId);
    let rows: ChatMessage[]; let hasMore = false;
    if (q.after !== undefined) rows = await this.d.chat.after(c.conversationId, userId, q.after, PAGE * 4);
    else {
      rows = q.before !== undefined ? await this.d.chat.before(c.conversationId, userId, q.before, PAGE + 1) : await this.d.chat.latest(c.conversationId, userId, PAGE + 1);
      hasMore = rows.length > PAGE; if (hasMore) rows = rows.slice(rows.length - PAGE);
    }
    return {
      hasPartner: !!c.partnerId,
      messages: rows.map(m => this.view(userId, m)),
      hasMore,
      deleted: await this.d.chat.recentlyDeleted(c.conversationId, new Date(this.d.clock.now().getTime() - 7 * DAY)),
      cleared: await this.cleared(c.conversationId),
      partnerReadUpTo: c.partnerId && await this.receipts(userId, c.partnerId) ? await this.d.chat.readUpTo(c.conversationId, userId) : 0,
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

  /** Purge horaire : fichiers audio des messages supprimés (compte supprimé). */
  private async cleared(c: string) { const x = await this.d.chat.clearedInfo(c); return x ? { at: x.at.toISOString(), by: x.by } : null; }

  /** Supprimer un de ses messages, pour les deux. */
  async remove(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.chat.deleteOwn(c.conversationId, id, userId, this.d.clock.now())) throw new AppError('not_found', 404);
    void this.purge().catch(() => undefined);
    return { ok: true };
  }

  /** Effacer SES messages : tous (0) ou ceux de plus de 30, 90 ou 365 jours. Jamais ceux du partenaire. Trace visible des deux. */
  async clear(userId: string, olderThanDays: number) {
    if (!(CLEAR_PERIODS as readonly number[]).includes(olderThanDays)) throw new AppError('invalid_olderThanDays');
    const c = await this.ctx(userId); const now = this.d.clock.now();
    const removed = await this.d.chat.clear(c.conversationId, new Date(now.getTime() - olderThanDays * DAY + (olderThanDays ? 0 : 1)), userId, now);
    void this.purge().catch(() => undefined);
    return { removed };
  }

  /** Archive de la conversation (texte et mention des vocaux) à garder sur l'appareil. */
  async archive(userId: string) {
    const c = await this.ctx(userId);
    const members = await this.d.repo.activeMembers(c.coupleId);
    const names = new Map<string, string>();
    for (const m of members) names.set(m.userId, (await this.d.repo.getUser(m.userId))?.displayName ?? '');
    const rows = await this.d.chat.archive(c.conversationId);
    return { exportedAt: this.d.clock.now().toISOString(), messages: rows.map(r => ({ at: r.at.toISOString(), from: names.get(r.senderId) ?? '', mine: r.senderId === userId, text: r.kind === 'voice' ? null : r.body, voiceSeconds: r.kind === 'voice' && r.durationMs ? Math.round(r.durationMs / 1000) : null })) };
  }

  async purge() {
    let n = 0;
    if (this.d.store) {
      const keys = await this.d.chat.pendingVoicePurges(200);
      for (const k of keys) { await this.d.store.delete(k).catch(() => undefined); await this.d.chat.markVoicePurged(k, this.d.clock.now()); }
      n = keys.length;
    }
    await this.d.chat.hardDelete(new Date(this.d.clock.now().getTime() - 30 * DAY));
    return n;
  }
}
