// Adaptateur PostgreSQL des souvenirs (Phase 2) et du cycle de vie du compte. Requêtes paramétrées uniquement ;
// les règles fortes (partage par le seul propriétaire, « sauvegardé » vérifié, révocation à la suppression ou à la
// séparation) restent dans les déclencheurs SQL.
import type { MemoriesRepo, MemoryRow, MediaRow, NewMemory } from '../app/memories.service.ts';
import type { LifecycleRepo } from '../app/lifecycle.service.ts';
import { AppError } from '../app/ports.ts';
import { PgError, type Db, type Row } from './pg.ts';

const SELECT = `
  SELECT r.id, r.owner_user_id, r.title, r.note, r.taken_on::text AS taken_on, r.created_at, r.deleted_at, r.version,
         m.storage_key, m.mime_type, m.size_bytes, m.sha256, m.upload_state, m.backup_state,
         COALESCE((SELECT array_agg(g.couple_id::text) FROM share_grants g WHERE g.resource_id = r.id AND g.revoked_at IS NULL), '{}') AS shares
    FROM privacy_resources r LEFT JOIN media_assets m ON m.resource_id = r.id`;

function toRow(r: Row): MemoryRow {
  const media: MediaRow | null = r.storage_key ? {
    storageKey: r.storage_key as string, mime: r.mime_type as MediaRow['mime'], size: Number(r.size_bytes), sha256: r.sha256 as Buffer,
    uploadState: r.upload_state as MediaRow['uploadState'], backupState: r.backup_state as MediaRow['backupState'],
  } : null;
  return {
    id: r.id as string, ownerId: r.owner_user_id as string, title: r.title as string, note: (r.note as string | null) ?? null,
    takenOn: (r.taken_on as string | null) ?? null, createdAt: r.created_at as Date, deletedAt: (r.deleted_at as Date | null) ?? null,
    version: r.version as number, media, shareCoupleIds: parseArray(r.shares),
  };
}
/** Le client natif renvoie les tableaux PostgreSQL en texte « {a,b} ». */
function parseArray(v: unknown): string[] {
  if (Array.isArray(v)) return v as string[];
  const s = String(v ?? '{}');
  return s === '{}' ? [] : s.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, ''));
}
const denied = (e: unknown) => e instanceof PgError && (e.sqlState === '42501' || e.sqlState === '23514');

export class PgMemoriesRepo implements MemoriesRepo {
  constructor(private db: Db) {}

  async create(m: NewMemory, media: Omit<MediaRow, 'uploadState' | 'backupState'> | null, shareCoupleId: string | null) {
    try {
      await this.db.tx(async q => {
        await q.query('INSERT INTO privacy_resources (id, owner_user_id, kind, title, note, taken_on, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [m.id, m.ownerId, media ? 'media' : 'memory', m.title, m.note, m.takenOn, m.createdAt]);
        if (media) await q.query('INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256) VALUES ($1,$2,$3,$4,$5)',
          [m.id, media.storageKey, media.mime, media.size, media.sha256]);
        if (shareCoupleId) await q.query('INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ($1,$2,$3)', [m.id, shareCoupleId, m.ownerId]);
      });
    } catch (e) { if (denied(e)) throw new AppError('forbidden', 403); throw e; }
  }
  async get(id: string) { const [r] = await this.db.query(`${SELECT} WHERE r.id = $1`, [id]); return r ? toRow(r) : null; }
  async listOwn(userId: string) { return (await this.db.query(`${SELECT} WHERE r.owner_user_id = $1 AND r.deleted_at IS NULL ORDER BY r.created_at DESC`, [userId])).map(toRow); }
  async listSharedTo(coupleId: string, excludeOwner: string) {
    return (await this.db.query(`${SELECT} WHERE r.deleted_at IS NULL AND r.owner_user_id <> $2
      AND EXISTS (SELECT 1 FROM share_grants g WHERE g.resource_id = r.id AND g.couple_id = $1 AND g.revoked_at IS NULL) ORDER BY r.created_at DESC`, [coupleId, excludeOwner])).map(toRow);
  }
  async update(id: string, p: { title: string; note: string | null; takenOn: string | null }, expectedVersion: number) {
    const r = await this.db.query('UPDATE privacy_resources SET title = $2, note = $3, taken_on = $4, version = version + 1, updated_at = now() WHERE id = $1 AND version = $5 AND deleted_at IS NULL RETURNING id',
      [id, p.title, p.note, p.takenOn, expectedVersion]);
    return r.length === 1;
  }
  async share(id: string, coupleId: string, by: string) {
    try {
      const r = await this.db.query(`INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ($1,$2,$3)
        ON CONFLICT (resource_id, couple_id) WHERE revoked_at IS NULL DO NOTHING RETURNING id`, [id, coupleId, by]);
      return r.length === 1;
    } catch (e) { if (denied(e)) throw new AppError('forbidden', 403); throw e; }
  }
  async revokeAll(id: string, by: string, at: Date) {
    return (await this.db.query('UPDATE share_grants SET revoked_at = $3, revoked_by = $2 WHERE resource_id = $1 AND revoked_at IS NULL RETURNING couple_id', [id, by, at]))
      .map(r => r.couple_id as string);
  }
  async setMediaState(id: string, state: 'verified' | 'failed', at: Date) {
    if (state === 'verified') await this.db.query(`UPDATE media_assets SET upload_state = 'verified', verified_at = $2, backup_state = 'saved' WHERE resource_id = $1`, [id, at]);
    else await this.db.query(`UPDATE media_assets SET upload_state = 'failed', backup_state = 'failed' WHERE resource_id = $1 AND backup_state <> 'saved'`, [id]);
  }
  async softDelete(id: string, at: Date) { await this.db.query('UPDATE privacy_resources SET deleted_at = $2 WHERE id = $1 AND deleted_at IS NULL', [id, at]); }
  async usage(userId: string) { const [r] = await this.db.query('SELECT bytes FROM user_storage_usage WHERE user_id = $1', [userId]); return Number(r?.bytes ?? 0); }
  async pendingPurges(limit: number) {
    return (await this.db.query(`SELECT m.storage_key FROM media_assets m JOIN privacy_resources r ON r.id = m.resource_id
      WHERE r.deleted_at IS NOT NULL AND m.purged_at IS NULL ORDER BY r.deleted_at LIMIT $1`, [limit])).map(r => ({ storageKey: r.storage_key as string }));
  }
  async markPurged(storageKey: string, at: Date) { await this.db.query('UPDATE media_assets SET purged_at = $2 WHERE storage_key = $1', [storageKey, at]); }
  async event(coupleId: string, type: string, resourceId: string) {
    await this.db.query(`INSERT INTO sync_events (scope_type, scope_id, event_type, resource_id) VALUES ('couple', $1, $2, $3)`, [coupleId, type, resourceId]);
  }
}

export class PgLifecycleRepo implements LifecycleRepo {
  constructor(private db: Db) {}

  async dissolveCouple(coupleId: string, at: Date) {
    return this.db.tx(async q => {
      await q.query('SELECT id FROM couples WHERE id = $1 FOR UPDATE', [coupleId]);
      const members = (await q.query('UPDATE couple_memberships SET left_at = GREATEST($2, joined_at) WHERE couple_id = $1 AND left_at IS NULL RETURNING user_id', [coupleId, at])).map(r => r.user_id as string);
      await q.query(`UPDATE couples SET status = 'dissolved', dissolved_at = $2 WHERE id = $1 AND status = 'active'`, [coupleId, at]);
      await q.query('UPDATE couple_invitations SET revoked_at = $2 WHERE couple_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL', [coupleId, at]);
      return members;
    });
  }

  async softDeleteUser(userId: string, at: Date) {
    await this.db.tx(async q => {
      await q.query('UPDATE privacy_resources SET deleted_at = $2 WHERE owner_user_id = $1 AND deleted_at IS NULL', [userId, at]);
      await q.query('UPDATE messages SET deleted_at = $2, body = NULL, attachment_id = NULL WHERE sender_id = $1 AND deleted_at IS NULL', [userId, at]);
      await q.query('UPDATE device_sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, at]);
      await q.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
      await q.query('DELETE FROM oauth_identities WHERE user_id = $1', [userId]);
      await q.query('DELETE FROM password_credentials WHERE user_id = $1', [userId]);
      await q.query('DELETE FROM user_channels WHERE user_id = $1', [userId]); // l'e-mail et le numéro redeviennent libres
      await q.query(`UPDATE identity_verifications SET status = 'revoked' WHERE user_id = $1 AND status = 'verified'`, [userId]);
      await q.query(`UPDATE users SET status = 'deleted', deleted_at = $2, display_name = '-', updated_at = now() WHERE id = $1`, [userId, at]);
    });
  }

  async purgeUsers(before: Date) {
    const r = await this.db.query(`DELETE FROM users u WHERE u.status = 'deleted' AND u.deleted_at < $1
      AND NOT EXISTS (SELECT 1 FROM privacy_resources r JOIN media_assets m ON m.resource_id = r.id WHERE r.owner_user_id = u.id AND m.purged_at IS NULL)
      RETURNING u.id`, [before]);
    return r.length;
  }

  async coupleInfo(coupleId: string) {
    const [r] = await this.db.query('SELECT created_at, important_date::text AS since FROM couples WHERE id = $1', [coupleId]);
    return r ? { createdAt: r.created_at as Date, since: (r.since as string | null) ?? null } : null;
  }
}
