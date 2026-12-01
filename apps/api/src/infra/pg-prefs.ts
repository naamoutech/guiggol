// Adaptateur PostgreSQL des réglages personnels (migration 0012).
import type { Prefs, PrefsRepo } from '../app/prefs.service.ts';
import type { Db } from './pg.ts';

export class PgPrefsRepo implements PrefsRepo {
  constructor(private db: Db) {}
  async get(userId: string) {
    const [r] = await this.db.query('SELECT prefs FROM users WHERE id = $1', [userId]);
    return (r?.prefs as Partial<Prefs> | undefined) ?? {};
  }
  async merge(userId: string, patch: Partial<Prefs>) {
    const [r] = await this.db.query('UPDATE users SET prefs = prefs || $2::jsonb WHERE id = $1 RETURNING prefs', [userId, JSON.stringify(patch)]);
    return (r?.prefs as Partial<Prefs> | undefined) ?? {};
  }
  async look(userId: string) { const [r] = await this.db.query('SELECT avatar, gender FROM users WHERE id = $1', [userId]); return { avatar: (r?.avatar as string | null) ?? null, gender: (r?.gender as string | null) ?? null }; }
  async setLook(userId: string, look: { avatar?: string | null | undefined; gender?: 'male' | 'female' | undefined }) {
    if (look.avatar !== undefined) await this.db.query('UPDATE users SET avatar = $2 WHERE id = $1', [userId, look.avatar]);
    if (look.gender !== undefined) await this.db.query('UPDATE users SET gender = $2 WHERE id = $1', [userId, look.gender]);
  }
  async providers(userId: string) {
    return (await this.db.query('SELECT provider FROM oauth_identities WHERE user_id = $1 ORDER BY provider', [userId])).map(r => r.provider as string);
  }
}
