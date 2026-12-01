// Adaptateur PostgreSQL des abonnements push (migration 0018).
import type { PushRepo, PushSub } from '../app/push.service.ts';
import type { Db } from './pg.ts';

export class PgPushRepo implements PushRepo {
  constructor(private db: Db) {}
  async upsert(userId: string, s: PushSub) {
    await this.db.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, revoked_at = NULL`, [userId, s.endpoint, s.p256dh, s.auth]);
  }
  async remove(userId: string, endpoint: string) { await this.db.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [userId, endpoint]); }
  async forUser(userId: string) {
    return (await this.db.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 AND revoked_at IS NULL', [userId]))
      .map(r => ({ id: r.id as string, endpoint: r.endpoint as string, p256dh: r.p256dh as string, auth: r.auth as string }));
  }
  async drop(id: string) { await this.db.query('DELETE FROM push_subscriptions WHERE id = $1', [id]); }
  async ok(id: string, at: Date) { await this.db.query('UPDATE push_subscriptions SET last_ok_at = $2 WHERE id = $1', [id, at]); }
}
