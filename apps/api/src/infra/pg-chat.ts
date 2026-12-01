// Adaptateur PostgreSQL de la messagerie (tables conversations, messages, message_receipts de la migration 0001).
// Les déclencheurs SQL refusent un expéditeur qui n'est plus membre, non certifié hors délai, ou suspendu.
import type { ChatRepo, ChatMessage } from '../app/chat.service.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

const COLS = 'id, seq, sender_id, body, server_received_at';
const toMsg = (r: Row): ChatMessage => ({ id: r.id as string, seq: Number(r.seq), senderId: r.sender_id as string, body: r.body as string, at: r.server_received_at as Date });

export class PgChatRepo implements ChatRepo {
  constructor(private db: Db) {}

  async conversationFor(coupleId: string) {
    const [r] = await this.db.query(`INSERT INTO conversations (couple_id) VALUES ($1)
      ON CONFLICT (couple_id) DO UPDATE SET couple_id = EXCLUDED.couple_id RETURNING id`, [coupleId]);
    return r!.id as string;
  }

  async insert(m: { id: string; conversationId: string; senderId: string; clientId: string; body: string; at: Date }) {
    try {
      const [r] = await this.db.query(`INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, server_received_at)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (conversation_id, sender_id, client_message_id) DO NOTHING RETURNING ${COLS}`,
        [m.id, m.conversationId, m.senderId, m.clientId, m.body, m.at]);
      if (r) return toMsg(r);
      const [e] = await this.db.query(`SELECT ${COLS} FROM messages WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3`, [m.conversationId, m.senderId, m.clientId]);
      return toMsg(e!);
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '42501') throw new AppError('forbidden', 403);
      throw e;
    }
  }

  async latest(c: string, limit: number) {
    return (await this.db.query(`SELECT * FROM (SELECT ${COLS} FROM messages WHERE conversation_id = $1 AND deleted_at IS NULL ORDER BY seq DESC LIMIT $2) t ORDER BY seq`, [c, limit])).map(toMsg);
  }
  async before(c: string, seq: number, limit: number) {
    return (await this.db.query(`SELECT * FROM (SELECT ${COLS} FROM messages WHERE conversation_id = $1 AND seq < $2 AND deleted_at IS NULL ORDER BY seq DESC LIMIT $3) t ORDER BY seq`, [c, seq, limit])).map(toMsg);
  }
  async after(c: string, seq: number, limit: number) {
    return (await this.db.query(`SELECT ${COLS} FROM messages WHERE conversation_id = $1 AND seq > $2 AND deleted_at IS NULL ORDER BY seq LIMIT $3`, [c, seq, limit])).map(toMsg);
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
    const [r] = await this.db.query(`SELECT count(*) AS n FROM messages m
      WHERE m.conversation_id = $1 AND m.sender_id <> $2 AND m.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM message_receipts r WHERE r.message_id = m.id AND r.user_id = $2 AND r.read_at IS NOT NULL)`, [c, readerId]);
    return Number(r?.n ?? 0);
  }
}
