// Adaptateur PostgreSQL de « Je pense à toi » (migration 0009).
import type { PulseRepo, PulseRow } from '../app/pulse.service.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

const toRow = (r: Row): PulseRow => ({ id: r.id as string, senderId: r.sender_id as string, at: r.created_at as Date, seenAt: (r.seen_at as Date | null) ?? null });

export class PgPulseRepo implements PulseRepo {
  constructor(private db: Db) {}
  async insert(p: { id: string; coupleId: string; senderId: string; clientId: string; at: Date; mood?: string | null }) {
    try {
      const [r] = await this.db.query(`INSERT INTO pulses (id, couple_id, sender_id, client_id, created_at, mood) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (sender_id, client_id) DO NOTHING RETURNING id, sender_id, created_at, seen_at`, [p.id, p.coupleId, p.senderId, p.clientId, p.at, p.mood ?? null]);
      if (r) return toRow(r);
      const [e] = await this.db.query('SELECT id, sender_id, created_at, seen_at FROM pulses WHERE sender_id = $1 AND client_id = $2', [p.senderId, p.clientId]);
      return toRow(e!);
    } catch (e) { if (e instanceof PgError && e.sqlState === '42501') throw new AppError('forbidden', 403); throw e; }
  }
  async lastFrom(coupleId: string, senderId: string) {
    const [r] = await this.db.query('SELECT id, sender_id, created_at, seen_at FROM pulses WHERE couple_id = $1 AND sender_id = $2 ORDER BY created_at DESC LIMIT 1', [coupleId, senderId]);
    return r ? toRow(r) : null;
  }
  async unseenFrom(coupleId: string, senderId: string) {
    const [r] = await this.db.query(`SELECT count(*) AS n, max(created_at) AS last,
      (SELECT mood FROM pulses WHERE couple_id = $1 AND sender_id = $2 AND seen_at IS NULL ORDER BY created_at DESC LIMIT 1) AS mood
      FROM pulses WHERE couple_id = $1 AND sender_id = $2 AND seen_at IS NULL`, [coupleId, senderId]);
    return { count: Number(r?.n ?? 0), last: (r?.last as Date | null) ?? null, mood: (r?.mood as string | null) ?? null };
  }
  async markSeen(coupleId: string, senderId: string, at: Date) {
    await this.db.query('UPDATE pulses SET seen_at = GREATEST($3, created_at) WHERE couple_id = $1 AND sender_id = $2 AND seen_at IS NULL', [coupleId, senderId, at]);
  }
}
