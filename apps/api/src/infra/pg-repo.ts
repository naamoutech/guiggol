// Adaptateur PostgreSQL des parcours de la Phase 1 (identité, sessions, couple, invitation, certification).
// Toutes les valeurs passent en paramètres ($1, $2…). Les règles fortes restent dans la base
// (déclencheurs, index uniques) : ici on traduit seulement leurs refus en erreurs de l'application.
import type { Repo, User, Channel, CodeRow, SessionRow, CoupleRow, Membership, InvitationRow, VerificationRow, Locale } from '../app/ports.ts';
import { AppError, type AuditEvent, type OAuthProvider } from '../app/ports.ts';
import { assertSafeAudit } from '../app/audit.ts';
import type { CodePurpose } from '../core/otp.ts';
import type { CounterStore } from '../core/rate-limit.ts';
import { PgError, type Db, type Row } from './pg.ts';

const iso = (d: Date) => d.toISOString();
const monthStart = (m: string) => `${m}-01`;

function toUser(r: Row): User {
  return { id: r.id as string, displayName: r.display_name as string, birthDate: r.birth_date as string, country: (r.country as string).trim(), locale: r.locale as Locale, createdAt: r.created_at as Date, status: r.status as User['status'], gender: (r.gender as User['gender']) ?? null, avatar: (r.avatar as string | null) ?? null };
}
const toChannel = (r: Row): Channel => ({ userId: r.user_id as string, kind: r.kind as Channel['kind'], value: r.value as string, verifiedAt: (r.verified_at as Date | null) ?? null });
const toCode = (r: Row): CodeRow => ({ id: r.id as string, channelValue: r.value as string, purpose: r.purpose as CodePurpose, codeHash: Buffer.from(r.code_hash as string, 'hex'), createdAt: r.created_at as Date, expiresAt: r.expires_at as Date, attempts: r.attempts as number, consumedAt: (r.consumed_at as Date | null) ?? null });
const toSession = (r: Row): SessionRow => ({ id: r.id as string, userId: r.user_id as string, tokenHash: r.token_hash as Buffer, createdAt: r.created_at as Date, expiresAt: r.expires_at as Date, revokedAt: (r.revoked_at as Date | null) ?? null, device: (r.device_label as string | null) ?? '' });
const toMember = (r: Row): Membership => ({ coupleId: r.couple_id as string, userId: r.user_id as string, role: r.role as Membership['role'], leftAt: (r.left_at as Date | null) ?? null });

export class PgRepo implements Repo {
  constructor(private db: Db) {}

  async oauthUser(provider: OAuthProvider, subject: string) {
    const [r] = await this.db.query('SELECT user_id FROM oauth_identities WHERE provider = $1 AND subject = $2', [provider, subject]);
    return (r?.user_id as string | undefined) ?? null;
  }
  async linkOAuth(userId: string, provider: OAuthProvider, subject: string) {
    try { await this.db.query('INSERT INTO oauth_identities (user_id, provider, subject) VALUES ($1,$2,$3)', [userId, provider, subject]); }
    catch (e) { if (e instanceof PgError && e.sqlState === '23505') throw new AppError('oauth_already_linked', 409); throw e; }
  }
  async audit(e: AuditEvent) {
    assertSafeAudit(e);
    await this.db.query('INSERT INTO audit_events (actor_id, action, resource_id, metadata) VALUES ($1,$2,$3,$4::jsonb)',
      [e.actorId, e.action, e.resourceId ?? null, JSON.stringify(e.meta ?? {})]);
  }

  async insertUser(u: User) {
    await this.db.query('INSERT INTO users (id, display_name, birth_date, country, locale, status, created_at, gender, avatar) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [u.id, u.displayName, u.birthDate, u.country, u.locale, u.status, iso(u.createdAt), u.gender ?? null, u.avatar ?? null]);
  }
  async getUser(id: string) {
    const [r] = await this.db.query('SELECT id, display_name, birth_date::text AS birth_date, country, locale, created_at, status, gender, avatar FROM users WHERE id = $1', [id]);
    return r ? toUser(r) : null;
  }
  async updateUser(id: string, p: Partial<User>) {
    await this.db.query(`UPDATE users SET display_name = COALESCE($2, display_name), locale = COALESCE($3, locale), status = COALESCE($4, status), updated_at = now() WHERE id = $1`,
      [id, p.displayName ?? null, p.locale ?? null, p.status ?? null]);
  }

  async findChannel(value: string) {
    const [r] = await this.db.query('SELECT user_id, kind, value, verified_at FROM user_channels WHERE value = $1 ORDER BY verified_at IS NULL, created_at DESC LIMIT 1', [value]);
    return r ? toChannel(r) : null;
  }
  async upsertChannel(c: Channel) {
    try {
      const up = await this.db.query('UPDATE user_channels SET verified_at = $3 WHERE user_id = $1 AND value = $2 RETURNING id', [c.userId, c.value, c.verifiedAt ? iso(c.verifiedAt) : null]);
      if (!up.length) await this.db.query('INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ($1,$2,$3,$4)', [c.userId, c.kind, c.value, c.verifiedAt ? iso(c.verifiedAt) : null]);
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23505') throw new AppError('channel_taken', 409);
      throw e;
    }
  }
  async channelsOf(userId: string) {
    return (await this.db.query('SELECT user_id, kind, value, verified_at FROM user_channels WHERE user_id = $1 ORDER BY kind, verified_at IS NULL', [userId])).map(toChannel);
  }
  async setPendingChannel(userId: string, kind: Channel['kind'], value: string) {
    await this.db.tx(async q => {
      await q.query('DELETE FROM user_channels WHERE user_id = $1 AND kind = $2 AND verified_at IS NULL', [userId, kind]);
      await q.query('INSERT INTO user_channels (user_id, kind, value) VALUES ($1,$2,$3)', [userId, kind, value]);
    });
  }
  async promoteChannel(userId: string, value: string, at: Date) {
    try {
      return await this.db.tx(async q => {
        const [p] = await q.query('SELECT id, kind FROM user_channels WHERE user_id = $1 AND value = $2 AND verified_at IS NULL FOR UPDATE', [userId, value]);
        if (!p) throw new AppError('no_active_code');
        const [old] = await q.query('DELETE FROM user_channels WHERE user_id = $1 AND kind = $2 AND verified_at IS NOT NULL RETURNING value', [userId, p.kind as string]);
        await q.query('UPDATE user_channels SET verified_at = $2 WHERE id = $1', [p.id as string, iso(at)]);
        return (old?.value as string | undefined) ?? null;
      });
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23505') throw new AppError('channel_taken', 409);
      throw e;
    }
  }
  async setPassword(userId: string, hash: string) {
    await this.db.query(`INSERT INTO password_credentials (user_id, password_hash) VALUES ($1,$2)
      ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`, [userId, hash]);
  }
  async getPassword(userId: string) {
    const [r] = await this.db.query('SELECT password_hash FROM password_credentials WHERE user_id = $1', [userId]);
    return (r?.password_hash as string | undefined) ?? null;
  }

  async insertCode(c: CodeRow) {
    const delivery = c.channelValue.startsWith('+') ? 'whatsapp' : 'email'; // aucun SMS (D-026)
    const rows = await this.db.query(`INSERT INTO verification_codes (id, channel_id, purpose, delivery, code_hash, attempts, expires_at, consumed_at, created_at)
      SELECT $1, id, $3, $4, $5, $6, $7, $8, $9 FROM user_channels WHERE value = $2 AND ($10::uuid IS NULL OR user_id = $10)
      ORDER BY verified_at IS NULL, created_at DESC LIMIT 1 RETURNING id`,
      [c.id, c.channelValue, c.purpose, delivery, c.codeHash.toString('hex'), c.attempts, iso(c.expiresAt), c.consumedAt ? iso(c.consumedAt) : null, iso(c.createdAt), c.userId ?? null]);
    if (!rows.length) throw new AppError('no_active_code');
  }
  async activeCode(value: string, purpose: CodePurpose, userId?: string) {
    const [r] = await this.db.query(`SELECT vc.id, ch.value, vc.purpose, vc.code_hash, vc.created_at, vc.expires_at, vc.attempts, vc.consumed_at
      FROM verification_codes vc JOIN user_channels ch ON ch.id = vc.channel_id
      WHERE ch.value = $1 AND vc.purpose = $2 AND vc.consumed_at IS NULL AND ($3::uuid IS NULL OR ch.user_id = $3)
      ORDER BY vc.created_at DESC LIMIT 1`, [value, purpose, userId ?? null]);
    return r ? toCode(r) : null;
  }
  async updateCode(id: string, p: Partial<CodeRow>) {
    await this.db.query('UPDATE verification_codes SET attempts = COALESCE($2, attempts), consumed_at = COALESCE($3, consumed_at) WHERE id = $1',
      [id, p.attempts ?? null, p.consumedAt ? iso(p.consumedAt) : null]);
  }

  async insertSession(s: SessionRow) {
    await this.db.query('INSERT INTO device_sessions (id, user_id, token_hash, device_label, created_at, last_seen_at, expires_at) VALUES ($1,$2,$3,$4,$5,$5,$6)',
      [s.id, s.userId, s.tokenHash, s.device.slice(0, 120), iso(s.createdAt), iso(s.expiresAt)]);
  }
  async sessionByHash(hash: Buffer) {
    // Recherche par index unique sur l'empreinte ; la comparaison en temps constant est refaite par checkSession.
    const [r] = await this.db.query('SELECT * FROM device_sessions WHERE token_hash = $1', [hash]);
    return r ? toSession(r) : null;
  }
  async revokeSession(id: string, at: Date) { await this.db.query('UPDATE device_sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL', [id, iso(at)]); }
  async sessionsOf(userId: string) { return (await this.db.query('SELECT * FROM device_sessions WHERE user_id = $1 ORDER BY created_at DESC', [userId])).map(toSession); }

  async insertCouple(c: CoupleRow) { await this.db.query('INSERT INTO couples (id, important_date, created_at) VALUES ($1,$2,$3)', [c.id, c.since, iso(c.createdAt)]); }
  async activeMembership(userId: string) {
    const [r] = await this.db.query('SELECT * FROM couple_memberships WHERE user_id = $1 AND left_at IS NULL', [userId]);
    return r ? toMember(r) : null;
  }
  async activeMembers(coupleId: string) { return (await this.db.query('SELECT * FROM couple_memberships WHERE couple_id = $1 AND left_at IS NULL ORDER BY joined_at', [coupleId])).map(toMember); }
  /** Atomique : le déclencheur verrouille le couple (FOR UPDATE) et refuse un troisième membre. */
  async addMember(m: Membership) {
    try {
      await this.db.query('INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ($1,$2,$3)', [m.coupleId, m.userId, m.role]);
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23505') throw new AppError('already_in_couple', 409);
      if (e instanceof PgError && e.sqlState === '23514') throw new AppError('couple_full', 409);
      throw e;
    }
  }

  async insertInvitation(i: InvitationRow) {
    // Une seule invitation ouverte par couple : la précédente est révoquée.
    await this.db.tx(async db => {
      await db.query('UPDATE couple_invitations SET revoked_at = now() WHERE couple_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL', [i.coupleId]);
      await db.query('INSERT INTO couple_invitations (id, couple_id, invited_by, token_hash, expires_at) VALUES ($1,$2,$3,$4,$5)', [i.id, i.coupleId, i.createdBy, i.tokenHash, iso(i.expiresAt)]);
    });
  }
  async invitationByHash(hash: Buffer) {
    const [r] = await this.db.query('SELECT * FROM couple_invitations WHERE token_hash = $1 AND revoked_at IS NULL', [hash]);
    return r ? { id: r.id as string, coupleId: r.couple_id as string, createdBy: r.invited_by as string, tokenHash: r.token_hash as Buffer, expiresAt: r.expires_at as Date, acceptedAt: (r.accepted_at as Date | null) ?? null } : null;
  }
  async markInvitationAccepted(id: string, at: Date, by: string) { await this.db.query('UPDATE couple_invitations SET accepted_at = $2, accepted_by = $3 WHERE id = $1', [id, iso(at), by]); }

  async verifications(): Promise<VerificationRow[]> {
    return (await this.db.query('SELECT * FROM identity_verifications')).map(r => ({
      userId: r.user_id as string, documentType: r.document_type as VerificationRow['documentType'], documentCountry: (r.document_country as string).trim(),
      documentFingerprint: r.document_fingerprint as Buffer, personFingerprint: r.person_fingerprint as Buffer, checkedBy: r.checked_by as VerificationRow['checkedBy'],
      status: r.status as VerificationRow['status'], imageDeletedAt: (r.image_deleted_at as Date | null) ?? null, decidedAt: r.decided_at as Date,
    }));
  }
  async insertVerification(v: VerificationRow) {
    const provider = v.checkedBy === 'team' ? 'guiggol_team' : (process.env.IDV_PROVIDER || 'provider');
    await this.db.query(`INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at, decided_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [v.userId, v.checkedBy, v.documentType, v.documentCountry, v.documentFingerprint, v.personFingerprint, provider, `decision-${v.decidedAt.getTime()}`, v.status, v.imageDeletedAt ? iso(v.imageDeletedAt) : null, iso(v.decidedAt)]);
  }

  async addOtpSpend(month: string, micros: number) {
    try {
      const [r] = await this.db.query(`INSERT INTO otp_message_spend_monthly (month, sent_count, spent_micros) VALUES ($1, 1, $2)
        ON CONFLICT (month) DO UPDATE SET sent_count = otp_message_spend_monthly.sent_count + 1, spent_micros = otp_message_spend_monthly.spent_micros + EXCLUDED.spent_micros
        RETURNING spent_micros`, [monthStart(month), micros]);
      return r!.spent_micros as number;
    } catch (e) {
      if (e instanceof PgError && e.sqlState === '23514') throw new AppError('whatsapp_budget_reached', 503);
      throw e;
    }
  }
  async otpSpend(month: string) {
    const [r] = await this.db.query('SELECT spent_micros FROM otp_message_spend_monthly WHERE month = $1', [monthStart(month)]);
    return (r?.spent_micros as number | undefined) ?? 0;
  }
}

/** Compteurs anti-abus dans PostgreSQL (table rate_limit_counters, migration 0005). */
export class PgCounterStore implements CounterStore {
  constructor(private db: Db) {}
  async incr(key: string, windowStartMs: number) {
    const [r] = await this.db.query(`INSERT INTO rate_limit_counters (key, window_start) VALUES ($1, $2)
      ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limit_counters.hits + 1 RETURNING hits`, [key.slice(0, 300), new Date(windowStartMs)]);
    return r!.hits as number;
  }
  /** À lancer régulièrement (pg-boss plus tard) : supprime les fenêtres terminées depuis plus d'un jour. */
  async purge(now: Date) { await this.db.query("DELETE FROM rate_limit_counters WHERE window_start < $1::timestamptz - INTERVAL '1 day'", [now]); }
}
