// Adaptateur PostgreSQL du Cercle conseil (migration 0013). Les règles sont dans CercleService ;
// la base refuse en plus toute écriture hors d'un échange ouvert (déclencheur enforce_cercle_sender).
import type { CercleRepo, CercleGroupRow, CercleMsgRow, CercleRequestRow } from '../app/cercle.service.ts';
import type { LifeStage, Theme } from '../../../../packages/shared/src/cercle.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

/** Prénoms des membres actifs d'un couple : « Awa & Moussa ». */
const NAMES = (col: string) => `(SELECT string_agg(split_part(btrim(u.display_name), ' ', 1), ' & ' ORDER BY m.joined_at)
  FROM couple_memberships m JOIN users u ON u.id = m.user_id WHERE m.couple_id = ${col} AND m.left_at IS NULL)`;
const BLOCKED = (a: string, b: string) => `EXISTS (SELECT 1 FROM cercle_blocks k WHERE (k.couple_id = ${a} AND k.blocked_couple_id = ${b}) OR (k.couple_id = ${b} AND k.blocked_couple_id = ${a}))`;

const toMsg = (r: Row): CercleMsgRow => ({ id: r.id as string, seq: Number(r.seq), groupId: r.group_id as string, senderId: (r.sender_id as string | null) ?? null, coupleId: r.couple_id as string, name: (r.name as string | null) ?? '', body: r.body as string, flagged: r.flagged as boolean, at: r.created_at as Date });

export class PgCercleRepo implements CercleRepo {
  constructor(private db: Db) {}

  async consents(coupleId: string) { return new Set((await this.db.query('SELECT user_id FROM cercle_consents WHERE couple_id = $1', [coupleId])).map(r => r.user_id as string)); }
  async setConsent(coupleId: string, userId: string, on: boolean) {
    if (on) await this.db.query('INSERT INTO cercle_consents (couple_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [coupleId, userId]);
    else await this.db.query('DELETE FROM cercle_consents WHERE couple_id = $1 AND user_id = $2', [coupleId, userId]);
  }
  async banned(userIds: string[]) {
    if (!userIds.length) return new Set<string>();
    return new Set((await this.db.query('SELECT user_id FROM cercle_bans WHERE user_id = ANY($1::uuid[])', [`{${userIds.join(',')}}`])).map(r => r.user_id as string));
  }
  async ban(userId: string) { await this.db.query('INSERT INTO cercle_bans (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]); }
  async stage(coupleId: string) { const [r] = await this.db.query('SELECT stage FROM cercle_profiles WHERE couple_id = $1', [coupleId]); return (r?.stage as LifeStage | undefined) ?? null; }
  async setStage(coupleId: string, stage: LifeStage) {
    await this.db.query('INSERT INTO cercle_profiles (couple_id, stage) VALUES ($1,$2) ON CONFLICT (couple_id) DO UPDATE SET stage = EXCLUDED.stage, updated_at = now()', [coupleId, stage]);
  }

  /** Fermeture du Cercle pour un couple : demandes closes, propositions annulées, échanges quittés (et fermés s'il ne reste qu'un couple). */
  async closeAllFor(coupleId: string, at: Date) {
    await this.db.tx(async q => {
      await q.query('UPDATE cercle_requests SET closed_at = $2 WHERE couple_id = $1 AND closed_at IS NULL', [coupleId, at]);
      await q.query(`UPDATE cercle_proposals SET status = 'cancelled', decided_at = $2 WHERE status = 'pending'
        AND (couple_id = $1 OR request_id IN (SELECT id FROM cercle_requests WHERE couple_id = $1))`, [coupleId, at]);
      const groups = (await q.query('UPDATE cercle_group_couples SET left_at = $2 WHERE couple_id = $1 AND left_at IS NULL RETURNING group_id', [coupleId, at])).map(r => r.group_id as string);
      for (const g of groups) await this.closeIfAlone(q, g, at);
    });
  }
  private async closeIfAlone(q: Db, groupId: string, at: Date) {
    await q.query(`UPDATE cercle_groups SET closed_at = $2 WHERE id = $1 AND closed_at IS NULL
      AND (SELECT count(*) FROM cercle_group_couples WHERE group_id = $1 AND left_at IS NULL) < 2`, [groupId, at]);
  }

  async countOpenRequests(coupleId: string) { const [r] = await this.db.query('SELECT count(*)::int AS n FROM cercle_requests WHERE couple_id = $1 AND closed_at IS NULL', [coupleId]); return Number(r?.n ?? 0); }
  async insertRequest(r: { coupleId: string; authorId: string; theme: Theme; intro: string; locale: string; at: Date }) {
    const [x] = await this.db.query('INSERT INTO cercle_requests (couple_id, author_id, theme, intro, locale, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [r.coupleId, r.authorId, r.theme, r.intro, r.locale, r.at]);
    return x!.id as string;
  }
  async request(id: string) {
    const [r] = await this.db.query('SELECT id, couple_id, theme, closed_at FROM cercle_requests WHERE id = $1', [id]);
    return r ? { id: r.id as string, coupleId: r.couple_id as string, theme: r.theme as Theme, closed: !!r.closed_at } : null;
  }
  async requestAuthor(id: string) { const [r] = await this.db.query('SELECT author_id FROM cercle_requests WHERE id = $1', [id]); return (r?.author_id as string | null) ?? null; }
  async closeRequest(id: string, coupleId: string, at: Date) {
    await this.db.tx(async q => {
      const rows = await q.query('UPDATE cercle_requests SET closed_at = $3 WHERE id = $1 AND couple_id = $2 AND closed_at IS NULL RETURNING id', [id, coupleId, at]);
      if (rows.length) await q.query(`UPDATE cercle_proposals SET status = 'cancelled', decided_at = $2 WHERE request_id = $1 AND status = 'pending'`, [id, at]);
    });
  }
  /** Tableau des demandes ouvertes (même langue), y compris les siennes, sans blocage, couples au Cercle ouvert. */
  async openRequests(locale: string, coupleId: string): Promise<CercleRequestRow[]> {
    return (await this.db.query(`SELECT r.id, r.couple_id, r.theme, r.intro, r.created_at, COALESCE(p.stage, 'ensemble') AS stage, ${NAMES('r.couple_id')} AS names
      FROM cercle_requests r LEFT JOIN cercle_profiles p ON p.couple_id = r.couple_id
      WHERE r.closed_at IS NULL AND r.locale = $1 AND (r.couple_id = $2 OR (NOT ${BLOCKED('r.couple_id', '$2')}
        AND (SELECT count(*) FROM cercle_consents c WHERE c.couple_id = r.couple_id) = 2
        AND NOT EXISTS (SELECT 1 FROM couple_memberships m JOIN cercle_bans b ON b.user_id = m.user_id WHERE m.couple_id = r.couple_id AND m.left_at IS NULL)))
      ORDER BY r.created_at DESC LIMIT 100`, [locale, coupleId])).map(r => ({
      id: r.id as string, coupleId: r.couple_id as string, theme: r.theme as Theme, intro: r.intro as string, at: r.created_at as Date,
      stage: r.stage as LifeStage, names: (r.names as string | null) ?? '', proposed: null,
    }));
  }
  async myRequests(coupleId: string) {
    const reqs = await this.db.query('SELECT id, theme, intro, created_at FROM cercle_requests WHERE couple_id = $1 AND closed_at IS NULL ORDER BY created_at DESC', [coupleId]);
    const props = await this.db.query(`SELECT x.id, x.request_id, x.created_at, COALESCE(p.stage, 'ensemble') AS stage, ${NAMES('x.couple_id')} AS names
      FROM cercle_proposals x LEFT JOIN cercle_profiles p ON p.couple_id = x.couple_id
      WHERE x.status = 'pending' AND x.request_id IN (SELECT id FROM cercle_requests WHERE couple_id = $1 AND closed_at IS NULL) ORDER BY x.created_at`, [coupleId]);
    return reqs.map(r => ({
      id: r.id as string, theme: r.theme as Theme, intro: r.intro as string, at: r.created_at as Date,
      proposals: props.filter(p => p.request_id === r.id).map(p => ({ id: p.id as string, names: (p.names as string | null) ?? '', stage: p.stage as LifeStage, at: p.created_at as Date })),
    }));
  }
  async insertProposal(requestId: string, coupleId: string, authorId: string, at: Date) {
    await this.db.query(`INSERT INTO cercle_proposals (request_id, couple_id, author_id, created_at) VALUES ($1,$2,$3,$4)
      ON CONFLICT (request_id, couple_id) DO UPDATE SET status = 'pending', author_id = EXCLUDED.author_id, created_at = EXCLUDED.created_at, decided_at = NULL
      WHERE cercle_proposals.status = 'cancelled'`, [requestId, coupleId, authorId, at]);
  }
  async proposal(id: string) {
    const [r] = await this.db.query('SELECT x.id, x.couple_id, x.status, x.request_id, r.couple_id AS owner_id, r.theme FROM cercle_proposals x JOIN cercle_requests r ON r.id = x.request_id WHERE x.id = $1', [id]);
    return r ? { id: r.id as string, coupleId: r.couple_id as string, status: r.status as string, requestId: r.request_id as string, ownerId: r.owner_id as string, theme: r.theme as Theme } : null;
  }
  async decline(id: string, at: Date) { await this.db.query(`UPDATE cercle_proposals SET status = 'declined', decided_at = $2 WHERE id = $1 AND status = 'pending'`, [id, at]); }
  /** Acceptation : un échange naît entre les deux couples, la demande se ferme, les autres propositions sont déclinées. */
  async createGroup(p: { proposalId: string; requestId: string; theme: Theme; couples: [string, string]; at: Date }) {
    return this.db.tx(async q => {
      const ok = await q.query(`UPDATE cercle_proposals SET status = 'accepted', decided_at = $2 WHERE id = $1 AND status = 'pending' RETURNING id`, [p.proposalId, p.at]);
      if (!ok.length) throw new AppError('already_decided', 409);
      const [g] = await q.query('INSERT INTO cercle_groups (theme, created_at) VALUES ($1,$2) RETURNING id', [p.theme, p.at]);
      for (const c of p.couples) await q.query('INSERT INTO cercle_group_couples (group_id, couple_id, joined_at) VALUES ($1,$2,$3)', [g!.id as string, c, p.at]);
      await q.query('UPDATE cercle_requests SET closed_at = $2 WHERE id = $1', [p.requestId, p.at]);
      await q.query(`UPDATE cercle_proposals SET status = 'declined', decided_at = $2 WHERE request_id = $1 AND status = 'pending'`, [p.requestId, p.at]);
      return g!.id as string;
    });
  }

  /** Prise d'une demande : fermée d'un coup (le premier couple l'obtient), échange créé, accords de l'auteur et du preneur. */
  async take(p: { requestId: string; takerCouple: string; accepters: string[]; at: Date }) {
    return this.db.tx(async q => {
      const [r] = await q.query('UPDATE cercle_requests SET closed_at = $2 WHERE id = $1 AND closed_at IS NULL RETURNING couple_id, theme', [p.requestId, p.at]);
      if (!r) throw new AppError('cercle_taken', 409);
      const [g] = await q.query('INSERT INTO cercle_groups (theme, created_at) VALUES ($1,$2) RETURNING id', [r.theme as string, p.at]);
      const gid = g!.id as string;
      for (const c of [r.couple_id as string, p.takerCouple]) await q.query('INSERT INTO cercle_group_couples (group_id, couple_id, joined_at) VALUES ($1,$2,$3)', [gid, c, p.at]);
      for (const u of p.accepters) await q.query('INSERT INTO cercle_group_accepts (group_id, user_id, accepted_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [gid, u, p.at]);
      await q.query(`UPDATE cercle_proposals SET status = 'cancelled', decided_at = $2 WHERE request_id = $1 AND status = 'pending'`, [p.requestId, p.at]);
      return gid;
    });
  }
  /** Accord d'une personne ; l'échange s'active à partir de 3 accords. */
  async accept(groupId: string, userId: string, at: Date, needed: number) {
    return this.db.tx(async q => {
      await q.query('INSERT INTO cercle_group_accepts (group_id, user_id, accepted_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [groupId, userId, at]);
      const [r] = await q.query('SELECT count(*)::int AS n FROM cercle_group_accepts WHERE group_id = $1', [groupId]);
      if (Number(r?.n ?? 0) < needed) return false;
      return (await q.query('UPDATE cercle_groups SET activated_at = $2 WHERE id = $1 AND activated_at IS NULL RETURNING id', [groupId, at])).length > 0;
    });
  }
  async accepts(groupId: string) { return (await this.db.query('SELECT user_id FROM cercle_group_accepts WHERE group_id = $1', [groupId])).map(r => r.user_id as string); }

  async myGroups(coupleId: string): Promise<CercleGroupRow[]> {
    return (await this.db.query(`SELECT g.id, g.theme, g.created_at, (g.closed_at IS NOT NULL OR gc.left_at IS NOT NULL) AS closed, gc.archived_at IS NOT NULL AS archived, g.activated_at IS NOT NULL AS active,
        (SELECT string_agg(${NAMES('o.couple_id')}, ' · ') FROM cercle_group_couples o WHERE o.group_id = g.id AND o.couple_id <> $1) AS others,
        (SELECT body FROM cercle_messages m WHERE m.group_id = g.id ORDER BY seq DESC LIMIT 1) AS last_body,
        (SELECT created_at FROM cercle_messages m WHERE m.group_id = g.id ORDER BY seq DESC LIMIT 1) AS last_at
      FROM cercle_group_couples gc JOIN cercle_groups g ON g.id = gc.group_id WHERE gc.couple_id = $1 AND gc.hidden_at IS NULL
      ORDER BY closed, COALESCE((SELECT max(created_at) FROM cercle_messages m WHERE m.group_id = g.id), g.created_at) DESC LIMIT 50`, [coupleId])).map(r => ({
      id: r.id as string, theme: r.theme as Theme, closed: r.closed as boolean, archived: r.archived as boolean, active: r.active as boolean, others: (r.others as string | null) ?? '',
      last: r.last_body ? { body: r.last_body as string, at: r.last_at as Date } : null, at: r.created_at as Date,
    }));
  }
  async membership(groupId: string, coupleId: string) {
    const [r] = await this.db.query('SELECT g.theme, g.closed_at, g.activated_at, gc.left_at FROM cercle_group_couples gc JOIN cercle_groups g ON g.id = gc.group_id WHERE gc.group_id = $1 AND gc.couple_id = $2 AND gc.hidden_at IS NULL', [groupId, coupleId]);
    return r ? { theme: r.theme as Theme, open: !r.closed_at && !r.left_at, active: !!r.activated_at } : null;
  }
  async groupCouples(groupId: string) {
    return (await this.db.query(`SELECT couple_id, left_at, ${NAMES('couple_id')} AS names FROM cercle_group_couples WHERE group_id = $1 ORDER BY joined_at`, [groupId]))
      .map(r => ({ coupleId: r.couple_id as string, names: (r.names as string | null) ?? '', left: !!r.left_at }));
  }
  async messages(groupId: string, after: number) {
    return (await this.db.query(`SELECT m.*, split_part(btrim(u.display_name), ' ', 1) AS name FROM cercle_messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.group_id = $1 AND m.seq > $2 ORDER BY m.seq LIMIT 300`, [groupId, after])).map(toMsg);
  }
  async insertMessage(m: { groupId: string; senderId: string; coupleId: string; clientId: string; body: string; flagged: boolean; at: Date }) {
    try {
      const [r] = await this.db.query(`INSERT INTO cercle_messages (group_id, sender_id, couple_id, client_id, body, flagged, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (sender_id, client_id) DO NOTHING RETURNING *`, [m.groupId, m.senderId, m.coupleId, m.clientId, m.body, m.flagged, m.at]);
      const row = r ?? (await this.db.query('SELECT * FROM cercle_messages WHERE sender_id = $1 AND client_id = $2', [m.senderId, m.clientId]))[0]!;
      return toMsg({ ...row, name: '' });
    } catch (e) { if (e instanceof PgError && e.sqlState === '42501') throw new AppError('cercle_group_closed', 409); throw e; }
  }
  async message(id: string) {
    const [r] = await this.db.query('SELECT * FROM cercle_messages WHERE id = $1', [id]);
    return r ? toMsg({ ...r, name: '' }) : null;
  }
  async leaveGroup(groupId: string, coupleId: string, at: Date) {
    await this.db.tx(async q => {
      await q.query('UPDATE cercle_group_couples SET left_at = $3 WHERE group_id = $1 AND couple_id = $2 AND left_at IS NULL', [groupId, coupleId, at]);
      await this.closeIfAlone(q, groupId, at);
    });
  }
  async setArchived(groupId: string, coupleId: string, at: Date | null) {
    await this.db.query('UPDATE cercle_group_couples SET archived_at = $3 WHERE group_id = $1 AND couple_id = $2', [groupId, coupleId, at]);
  }
  async hide(groupId: string, coupleId: string, at: Date) {
    await this.db.tx(async q => {
      await q.query('UPDATE cercle_group_couples SET hidden_at = $3, left_at = COALESCE(left_at, $3) WHERE group_id = $1 AND couple_id = $2', [groupId, coupleId, at]);
      await this.closeIfAlone(q, groupId, at);
      await q.query(`DELETE FROM cercle_groups g WHERE g.id = $1 AND g.closed_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM cercle_group_couples c WHERE c.group_id = g.id AND c.hidden_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM cercle_reports r JOIN cercle_messages m ON m.id = r.message_id WHERE m.group_id = g.id AND r.status = 'open')`, [groupId]);
    });
  }
  async insertReport(r: { messageId: string; reporterId: string; reporterCoupleId: string; reportedUserId: string | null; reason: string; excerpt: string; at: Date }) {
    const rows = await this.db.query(`INSERT INTO cercle_reports (message_id, reporter_id, reporter_couple_id, reported_user_id, reason, excerpt, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (reporter_couple_id, message_id) DO NOTHING RETURNING id`, [r.messageId, r.reporterId, r.reporterCoupleId, r.reportedUserId, r.reason, r.excerpt, r.at]);
    return rows.length > 0;
  }
  async reporterCouplesAgainst(userId: string) {
    const [r] = await this.db.query(`SELECT count(DISTINCT reporter_couple_id)::int AS n FROM cercle_reports WHERE reported_user_id = $1 AND status <> 'dismissed'`, [userId]);
    return Number(r?.n ?? 0);
  }
  async block(coupleId: string, other: string, at: Date) {
    await this.db.tx(async q => {
      await q.query('INSERT INTO cercle_blocks (couple_id, blocked_couple_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [coupleId, other, at]);
      const shared = (await q.query(`UPDATE cercle_group_couples SET left_at = $3 WHERE couple_id = $1 AND left_at IS NULL
        AND group_id IN (SELECT group_id FROM cercle_group_couples WHERE couple_id = $2) RETURNING group_id`, [coupleId, other, at])).map(r => r.group_id as string);
      for (const g of shared) await this.closeIfAlone(q, g, at);
      await q.query(`UPDATE cercle_proposals x SET status = 'cancelled', decided_at = $3 FROM cercle_requests r WHERE r.id = x.request_id AND x.status = 'pending'
        AND ((x.couple_id = $1 AND r.couple_id = $2) OR (x.couple_id = $2 AND r.couple_id = $1))`, [coupleId, other, at]);
    });
  }
  async isBlocked(a: string, b: string) { return (await this.db.query(`SELECT 1 AS x WHERE ${BLOCKED('$1::uuid', '$2::uuid')}`, [a, b])).length > 0; }
}
