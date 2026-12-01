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

  async pendingVoicePurges(limit: number) {
    return (await this.db.query(`SELECT v.storage_key FROM message_voice v JOIN messages m ON m.id = v.message_id
      WHERE m.deleted_at IS NOT NULL AND v.purged_at IS NULL LIMIT $1`, [limit])).map(r => r.storage_key as string);
  }
  async markVoicePurged(key: string, at: Date) { await this.db.query('UPDATE message_voice SET purged_at = $2 WHERE storage_key = $1', [key, at]); }
}
