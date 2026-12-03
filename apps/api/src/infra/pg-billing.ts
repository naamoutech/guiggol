// Adaptateur PostgreSQL des paiements (migration 0028).
import type { BillingRepo, LiveSub, ManualPayment, SubPatch } from '../app/billing.service.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

const toSub = (r: Row): LiveSub => ({
  id: r.id as string, coupleId: r.couple_id as string, payerId: r.payer_id as string, store: r.store as LiveSub['store'],
  storeRef: r.store_ref as string, storeToken: (r.store_token as string | null) ?? null,
  periodEndsAt: (r.period_ends_at as Date | null) ?? null, canceledAt: (r.canceled_at as Date | null) ?? null,
  paymentFailedAt: (r.payment_failed_at as Date | null) ?? null, autoRenew: r.auto_renew === true,
});
const toManual = (r: Row): ManualPayment => ({
  id: r.id as string, coupleId: r.couple_id as string, userId: r.user_id as string, userName: (r.display_name as string | null) ?? '',
  amountDeclared: Number(r.amount_declared), months: Number(r.months), transactionRef: r.transaction_ref as string, senderPhone: r.sender_phone as string,
  status: r.status as ManualPayment['status'], ratePerUsd: r.rate_per_usd == null ? null : Number(r.rate_per_usd),
  amountExpected: r.amount_expected == null ? null : Number(r.amount_expected), rejectReason: (r.reject_reason as string | null) ?? null,
  createdAt: r.created_at as Date, decidedAt: (r.decided_at as Date | null) ?? null,
});

async function writeLive(q: Db, coupleId: string, payerId: string, p: SubPatch) {
  const [cur] = await q.query('SELECT id FROM subscriptions WHERE couple_id = $1 AND ended_at IS NULL FOR UPDATE', [coupleId]);
  if (cur) {
    await q.query(`UPDATE subscriptions SET payer_id = $2, store = $3, store_ref = $4, store_token = COALESCE($5, store_token), period_ends_at = $6,
      canceled_at = $7, payment_failed_at = $8, auto_renew = $9, updated_at = now() WHERE id = $1`,
    [cur.id as string, payerId, p.store, p.storeRef, p.storeToken ?? null, p.periodEndsAt, p.canceledAt, p.paymentFailedAt, p.autoRenew]);
  } else {
    await q.query(`INSERT INTO subscriptions (couple_id, payer_id, store, store_ref, store_token, period_ends_at, canceled_at, payment_failed_at, auto_renew)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [coupleId, payerId, p.store, p.storeRef, p.storeToken ?? null, p.periodEndsAt, p.canceledAt, p.paymentFailedAt, p.autoRenew]);
  }
}
const mapErr = (e: unknown): never => {
  if (e instanceof PgError && e.sqlState === '23505') throw new AppError('purchase_used', 409);
  if (e instanceof PgError && e.sqlState === '42501') throw new AppError('no_couple', 409);
  throw e;
};

export class PgBillingRepo implements BillingRepo {
  constructor(private db: Db) {}
  async liveSub(coupleId: string) { const [r] = await this.db.query('SELECT * FROM subscriptions WHERE couple_id = $1 AND ended_at IS NULL', [coupleId]); return r ? toSub(r) : null; }
  async subByRef(ref: string) { const [r] = await this.db.query('SELECT * FROM subscriptions WHERE store_ref = $1', [ref]); return r ? toSub(r) : null; }
  async upsertLive(coupleId: string, payerId: string, p: SubPatch) {
    try { await this.db.tx(q => writeLive(q, coupleId, payerId, p)); } catch (e) { mapErr(e); }
  }
  async eventSeen(provider: string, id: string) { return (await this.db.query('SELECT 1 FROM billing_events WHERE provider = $1 AND event_id = $2', [provider, id])).length > 0; }
  async markEvent(provider: string, id: string, type: string) {
    await this.db.query('INSERT INTO billing_events (provider, event_id, event_type) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [provider, id, type]);
  }
  async insertManual(p: { coupleId: string; userId: string; amountDeclared: number; months: number; transactionRef: string; senderPhone: string }) {
    try {
      const [r] = await this.db.query(`INSERT INTO manual_payments (couple_id, user_id, amount_declared, months, transaction_ref, sender_phone)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [p.coupleId, p.userId, p.amountDeclared, p.months, p.transactionRef, p.senderPhone]);
      return r!.id as string;
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23505') throw new AppError(e.constraint === 'manual_payments_one_pending' ? 'payment_pending' : 'transaction_used', 409);
      if (e instanceof PgError && e.sqlState === '23514') throw new AppError('invalid_payment');
      throw e;
    }
  }
  async manualOf(coupleId: string) {
    return (await this.db.query(`SELECT p.*, u.display_name FROM manual_payments p JOIN users u ON u.id = p.user_id WHERE p.couple_id = $1 ORDER BY p.created_at DESC LIMIT 20`, [coupleId])).map(toManual);
  }
  async listManual(status: ManualPayment['status'], limit: number) {
    return (await this.db.query(`SELECT p.*, u.display_name FROM manual_payments p JOIN users u ON u.id = p.user_id WHERE p.status = $1
      ORDER BY ${status === 'pending' ? 'p.created_at ASC' : 'p.decided_at DESC'} LIMIT $2`, [status, limit])).map(toManual);
  }
  async getManual(id: string) { const [r] = await this.db.query('SELECT p.*, u.display_name FROM manual_payments p JOIN users u ON u.id = p.user_id WHERE p.id = $1', [id]); return r ? toManual(r) : null; }
  async approveManual(id: string, adminId: string, rate: number, expected: number, newEnd: (currentEnd: Date | null) => Date) {
    try {
      return await this.db.tx(async q => {
        const [p] = await q.query("SELECT * FROM manual_payments WHERE id = $1 AND status = 'pending' FOR UPDATE", [id]);
        if (!p) return false;
        const [cur] = await q.query('SELECT * FROM subscriptions WHERE couple_id = $1 AND ended_at IS NULL FOR UPDATE', [p.couple_id as string]);
        const end = newEnd(cur ? toSub(cur).periodEndsAt : null);
        await q.query(`UPDATE manual_payments SET status = 'approved', rate_per_usd = $2, amount_expected = $3, decided_by = $4, decided_at = now() WHERE id = $1`, [id, rate, expected, adminId]);
        await writeLive(q, p.couple_id as string, p.user_id as string, { store: 'orange_money', storeRef: `om:${id}`, storeToken: null, periodEndsAt: end, canceledAt: null, paymentFailedAt: null, autoRenew: false });
        return true;
      });
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23514') throw new AppError('amount_too_low', 409);
      return mapErr(e);
    }
  }
  async rejectManual(id: string, adminId: string, reason: string) {
    return (await this.db.query(`UPDATE manual_payments SET status = 'rejected', reject_reason = $3, decided_by = $2, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING id`, [id, adminId, reason])).length > 0;
  }
  async trialEnding(now: Date, days: number, trialDays: number) {
    // Essai du couple : compté depuis le plus ancien des deux comptes ; personne si le couple a déjà un Pro en cours.
    return (await this.db.query(`
      SELECT u.id AS user_id, LEAST(u.created_at, p.created_at) + make_interval(days => $3) AS ends_at
        FROM users u
        LEFT JOIN couple_memberships m ON m.user_id = u.id AND m.left_at IS NULL
        LEFT JOIN couple_memberships pm ON pm.couple_id = m.couple_id AND pm.user_id <> u.id AND pm.left_at IS NULL
        LEFT JOIN users p ON p.id = pm.user_id
       WHERE u.status = 'active'
         AND LEAST(u.created_at, p.created_at) + make_interval(days => $3) > $1::timestamptz
         AND LEAST(u.created_at, p.created_at) + make_interval(days => $3) <= $1::timestamptz + make_interval(days => $2)
         AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.couple_id = m.couple_id AND s.ended_at IS NULL AND s.period_ends_at > $1::timestamptz)
       LIMIT 1000`, [now, days, trialDays])).map(r => ({ userId: r.user_id as string, endsAt: r.ends_at as Date }));
  }
  async periodEnding(now: Date, days: number) {
    return (await this.db.query(`SELECT * FROM subscriptions WHERE ended_at IS NULL AND period_ends_at > $1::timestamptz
      AND period_ends_at <= $1::timestamptz + make_interval(days => $2) AND (auto_renew = false OR canceled_at IS NOT NULL) LIMIT 1000`, [now, days])).map(toSub);
  }
  async remind(userId: string, kind: 'trial_end' | 'period_end', endsAt: Date) {
    return (await this.db.query('INSERT INTO billing_reminders (user_id, kind, ends_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id', [userId, kind, endsAt])).length > 0;
  }
  async playToRefresh(now: Date) {
    return (await this.db.query(`SELECT * FROM subscriptions WHERE ended_at IS NULL AND store = 'google_play' AND store_token IS NOT NULL
      AND period_ends_at < $1::timestamptz + interval '1 day' AND period_ends_at > $1::timestamptz - interval '30 days' LIMIT 500`, [now])).map(toSub);
  }
  async isPlatformStaff(userId: string) {
    return (await this.db.query("SELECT 1 FROM platform_roles WHERE user_id = $1 AND role IN ('super_admin', 'support') AND revoked_at IS NULL", [userId])).length > 0;
  }
}
