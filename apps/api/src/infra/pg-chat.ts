// Adaptateur PostgreSQL de la messagerie (conversations, messages, message_receipts, message_voice).
// Les déclencheurs SQL refusent un expéditeur qui n'est plus membre, non certifié hors délai, ou suspendu.
import type { ChatRepo, ChatMessage, VoiceInfo } from '../app/chat.service.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

const SELECT = `SELECT m.id, m.seq, m.sender_id, m.kind, m.body, m.server_received_at, m.conversation_id,
  v.storage_key, v.mime, v.size_bytes, v.duration_ms, v.sha256, v.ready_at
  FROM messages m LEFT JOIN message_voice v ON v.message_id = m.id`;
const VISIBLE = `m.deleted_at IS NULL AND (m.kind = 'text' OR v.ready_at IS NOT NULL OR m.sender_id = $2)`;
const toMsg = (r: Row): ChatMessage & { conversationId: string } => ({
  id: r.id as string, seq: Number(r.seq), senderId: r.sender_id as string, kind: r.kind as 'text' | 'voice', body: (r.body as string | null) ?? null,
  at: r.server_received_at as Date, conversationId: r.conversation_id as string,
  voice: r.storage_key ? { storageKey: r.storage_key as string, mime: r.mime as string, size: Number(r.size_bytes), durationMs: Number(r.duration_ms), sha256: r.sha256 as Buffer, ready: !!r.ready_at } : null,
});
const denied = (e: unknown) => { if (e instanceof PgError && e.sqlState === '42501') throw new AppError('forbidden', 403); throw e; };

/** Tableau uuid[] renvoyé par le pilote (« {a,b} » ou tableau). */
const uuidArray = (v: unknown): string[] | null => v == null ? null : Array.isArray(v) ? v as string[] : String(v).replace(/^\{|\}$/g, '').split(',').filter(Boolean);

export class PgChatRepo implements ChatRepo {
  constructor(private db: Db) {}

  async conversationFor(coupleId: string) {
    const [r] = await this.db.query(`INSERT INTO conversations (couple_id) VALUES ($1)
      ON CONFLICT (couple_id) DO UPDATE SET couple_id = EXCLUDED.couple_id RETURNING id`, [coupleId]);
    return r!.id as string;
  }

  private async byClient(conversationId: string, senderId: string, clientId: string) {
    const [e] = await this.db.query(`${SELECT} WHERE m.conversation_id = $1 AND m.sender_id = $2 AND m.client_message_id = $3`, [conversationId, senderId, clientId]);
    return toMsg(e!);
  }

  async insert(m: { id: string; conversationId: string; senderId: string; clientId: string; body: string; at: Date }) {
    try {
      const r = await this.db.query(`INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, server_received_at)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (conversation_id, sender_id, client_message_id) DO NOTHING RETURNING id`,
        [m.id, m.conversationId, m.senderId, m.clientId, m.body, m.at]);
      void r;
      return await this.byClient(m.conversationId, m.senderId, m.clientId);
    } catch (e) { return denied(e); }
  }

  async insertVoice(m: { id: string; conversationId: string; senderId: string; clientId: string; at: Date; voice: Omit<VoiceInfo, 'ready'> }) {
    try {
      await this.db.tx(async q => {
        const r = await q.query(`INSERT INTO messages (id, conversation_id, sender_id, client_message_id, kind, server_received_at)
          VALUES ($1,$2,$3,$4,'voice',$5) ON CONFLICT (conversation_id, sender_id, client_message_id) DO NOTHING RETURNING id`,
          [m.id, m.conversationId, m.senderId, m.clientId, m.at]);
        if (r.length) await q.query('INSERT INTO message_voice (message_id, storage_key, mime, size_bytes, duration_ms, sha256) VALUES ($1,$2,$3,$4,$5,$6)',
          [m.id, m.voice.storageKey, m.voice.mime, m.voice.size, m.voice.durationMs, m.voice.sha256]);
      });
      return await this.byClient(m.conversationId, m.senderId, m.clientId);
    } catch (e) { return denied(e); }
  }

  async get(id: string) { const [r] = await this.db.query(`${SELECT} WHERE m.id = $1 AND m.deleted_at IS NULL`, [id]); return r ? toMsg(r) : null; }
  async markVoiceReady(id: string, at: Date) { await this.db.query('UPDATE message_voice SET ready_at = $2 WHERE message_id = $1 AND ready_at IS NULL', [id, at]); }

  async latest(c: string, viewer: string, limit: number) {
    return (await this.db.query(`SELECT * FROM (${SELECT} WHERE m.conversation_id = $1 AND ${VISIBLE} ORDER BY m.seq DESC LIMIT $3) t ORDER BY seq`, [c, viewer, limit])).map(toMsg);
  }
  async before(c: string, viewer: string, seq: number, limit: number) {
    return (await this.db.query(`SELECT * FROM (${SELECT} WHERE m.conversation_id = $1 AND ${VISIBLE} AND m.seq < $3 ORDER BY m.seq DESC LIMIT $4) t ORDER BY seq`, [c, viewer, seq, limit])).map(toMsg);
  }
  async after(c: string, viewer: string, seq: number, limit: number) {
    return (await this.db.query(`${SELECT} WHERE m.conversation_id = $1 AND ${VISIBLE} AND m.seq > $3 ORDER BY m.seq LIMIT $4`, [c, viewer, seq, limit])).map(toMsg);
  }

  async markRead(c: string, readerId: string, uptoSeq: number, at: Date) {
    await this.db.query(`INSERT INTO message_receipts (message_id, user_id, delivered_at, read_at)
      SELECT id, $2, $4, $4 FROM messages WHERE conversation_id = $1 AND sender_id <> $2 AND seq <= $3 AND deleted_at IS NULL
      ON CONFLICT (message_id, user_id) DO UPDATE SET delivered_at = COALESCE(message_receipts.delivered_at, EXCLUDED.delivered_at),
        read_at = COALESCE(message_receipts.read_at, GREATEST(EXCLUDED.read_at, message_receipts.delivered_at))`, [c, readerId, uptoSeq, at]);
  }

  async readUpTo(c: string, senderId: string) {
    const [r] = await this.db.query(`SELECT COALESCE(max(m.seq), 0) AS s FROM messages m
      JOIN message_receipts r ON r.message_id = m.id AND r.user_id <> m.sender_id AND r.read_at IS NOT NULL
      WHERE m.conversation_id = $1 AND m.sender_id = $2`, [c, senderId]);
    return Number(r?.s ?? 0);
  }

  async unreadCount(c: string, readerId: string) {
    const [r] = await this.db.query(`SELECT count(*) AS n FROM messages m LEFT JOIN message_voice v ON v.message_id = m.id
      WHERE m.conversation_id = $1 AND m.sender_id <> $2 AND m.deleted_at IS NULL AND (m.kind = 'text' OR v.ready_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM message_receipts r WHERE r.message_id = m.id AND r.user_id = $2 AND r.read_at IS NOT NULL)`, [c, readerId]);
    return Number(r?.n ?? 0);
  }

  /** Suppression par l'auteur : le texte est effacé tout de suite, le vocal à la purge. */
  async deleteOwn(c: string, id: string, senderId: string, at: Date) {
    return (await this.db.query('UPDATE messages SET deleted_at = $4, body = NULL WHERE id = $1 AND conversation_id = $2 AND sender_id = $3 AND deleted_at IS NULL RETURNING id', [id, c, senderId, at])).length > 0;
  }
  /** Effacement de ses propres messages jusqu'à une date (jamais ceux du partenaire). */
  async clear(c: string, before: Date, by: string, at: Date) {
    return this.db.tx(async q => {
      const n = (await q.query('UPDATE messages SET deleted_at = $3, body = NULL WHERE conversation_id = $1 AND sender_id = $4 AND server_received_at < $2 AND deleted_at IS NULL RETURNING id', [c, before, at, by])).length;
      await q.query('UPDATE conversations SET cleared_at = $2, cleared_by = $3 WHERE id = $1', [c, at, by]);
      return n;
    });
  }
  /** Messages d'un auteur dans une période (ou une liste), non supprimés. */
  async idsIn(c: string, senderId: string, since: Date | null, until: Date, ids: string[] | null) {
    return (await this.db.query(`SELECT id FROM messages WHERE conversation_id = $1 AND sender_id = $2 AND deleted_at IS NULL
      AND server_received_at <= $4 AND ($3::timestamptz IS NULL OR server_received_at >= $3) AND ($5::uuid[] IS NULL OR id = ANY($5::uuid[]))`,
      [c, senderId, since, until, ids ? `{${ids.join(',')}}` : null])).map(r => r.id as string);
  }
  async deleteIds(c: string, ids: string[], at: Date) {
    if (!ids.length) return 0;
    return (await this.db.query('UPDATE messages SET deleted_at = $3, body = NULL WHERE conversation_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL RETURNING id', [c, `{${ids.join(',')}}`, at])).length;
  }
  async insertDeleteRequest(r: { c: string; requester: string; target: string; scope: string; since: Date | null; until: Date; ids: string[] | null; count: number; at: Date }) {
    const [x] = await this.db.query(`INSERT INTO message_delete_requests (conversation_id, requester_id, target_id, scope, since, until, message_ids, count, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [r.c, r.requester, r.target, r.scope, r.since, r.until, r.ids ? `{${r.ids.join(',')}}` : null, r.count, r.at]);
    return x!.id as string;
  }
  async deleteRequests(c: string) {
    return (await this.db.query(`SELECT d.*, split_part(btrim(u.display_name), ' ', 1) AS requester_name FROM message_delete_requests d LEFT JOIN users u ON u.id = d.requester_id
      WHERE d.conversation_id = $1 AND d.status = 'pending' ORDER BY d.created_at`, [c])).map(r => ({
      id: r.id as string, requesterId: r.requester_id as string, targetId: r.target_id as string, name: (r.requester_name as string | null) ?? '',
      scope: r.scope as string, since: (r.since as Date | null) ?? null, until: r.until as Date, ids: uuidArray(r.message_ids), count: Number(r.count), at: r.created_at as Date }));
  }
  async decideDeleteRequest(c: string, id: string, targetId: string, accept: boolean, at: Date) {
    const [r] = await this.db.query(`UPDATE message_delete_requests SET status = $4, decided_at = $5 WHERE conversation_id = $1 AND id = $2 AND target_id = $3 AND status = 'pending'
      RETURNING requester_id, since, until, message_ids`, [c, id, targetId, accept ? 'accepted' : 'declined', at]);
    return r ? { requesterId: r.requester_id as string, since: (r.since as Date | null) ?? null, until: r.until as Date, ids: uuidArray(r.message_ids) } : null;
  }
  async insertDeleteEvent(c: string, actor: string, count: number, at: Date) {
    await this.db.query('INSERT INTO message_delete_events (conversation_id, actor_id, count, created_at) VALUES ($1,$2,$3,$4)', [c, actor, count, at]);
  }
  async openDeleteEvents(c: string, viewer: string) {
    return (await this.db.query(`SELECT e.id, e.count, e.created_at, split_part(btrim(u.display_name), ' ', 1) AS name FROM message_delete_events e LEFT JOIN users u ON u.id = e.actor_id
      WHERE e.conversation_id = $1 AND e.actor_id <> $2 AND e.acked_at IS NULL ORDER BY e.created_at`, [c, viewer]))
      .map(r => ({ id: r.id as string, count: Number(r.count), at: r.created_at as Date, name: (r.name as string | null) ?? '' }));
  }
  async ackDeleteEvent(c: string, id: string, viewer: string, ok: boolean, at: Date) {
    const [r] = await this.db.query('UPDATE message_delete_events SET acked_at = $4, ok = $5 WHERE conversation_id = $1 AND id = $2 AND actor_id <> $3 AND acked_at IS NULL RETURNING actor_id', [c, id, viewer, at, ok]);
    return (r?.actor_id as string | undefined) ?? null;
  }
  async clearedInfo(c: string) {
    const [r] = await this.db.query(`SELECT cv.cleared_at, split_part(btrim(u.display_name), ' ', 1) AS name FROM conversations cv LEFT JOIN users u ON u.id = cv.cleared_by WHERE cv.id = $1`, [c]);
    return r?.cleared_at ? { at: r.cleared_at as Date, by: (r.name as string | null) ?? '' } : null;
  }
  /** Identifiants supprimés récemment, pour les retirer des écrans déjà ouverts. */
  async recentlyDeleted(c: string, since: Date) {
    return (await this.db.query('SELECT id FROM messages WHERE conversation_id = $1 AND deleted_at > $2 ORDER BY deleted_at DESC LIMIT 500', [c, since])).map(r => r.id as string);
  }
  async archive(c: string) {
    return (await this.db.query(`SELECT m.server_received_at, m.kind, m.body, m.sender_id, v.duration_ms FROM messages m LEFT JOIN message_voice v ON v.message_id = m.id
      WHERE m.conversation_id = $1 AND m.deleted_at IS NULL AND (m.kind = 'text' OR v.ready_at IS NOT NULL) ORDER BY m.seq`, [c]))
      .map(r => ({ at: r.server_received_at as Date, kind: r.kind as string, body: (r.body as string | null) ?? null, senderId: r.sender_id as string, durationMs: r.duration_ms == null ? null : Number(r.duration_ms) }));
  }
  /** Effacement définitif des messages supprimés depuis plus de 30 jours (vocal déjà purgé, aucun signalement ouvert). */
  async hardDelete(olderThan: Date) {
    return (await this.db.query(`DELETE FROM messages m WHERE m.deleted_at < $1
      AND NOT EXISTS (SELECT 1 FROM message_voice v WHERE v.message_id = m.id AND v.purged_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM message_reports r WHERE r.message_id = m.id AND r.status = 'open') RETURNING m.id`, [olderThan])).length;
  }

  async pendingVoicePurges(limit: number) {
    return (await this.db.query(`SELECT v.storage_key FROM message_voice v JOIN messages m ON m.id = v.message_id
      WHERE m.deleted_at IS NOT NULL AND v.purged_at IS NULL LIMIT $1`, [limit])).map(r => r.storage_key as string);
  }
  async markVoicePurged(key: string, at: Date) { await this.db.query('UPDATE message_voice SET purged_at = $2 WHERE storage_key = $1', [key, at]); }
}
