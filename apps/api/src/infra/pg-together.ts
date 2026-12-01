// Adaptateur PostgreSQL de la vie à deux (migration 0019).
import type { DateKind, DateRow, ProjectRow, TogetherRepo } from '../app/together.service.ts';
import type { Db } from './pg.ts';

export class PgTogetherRepo implements TogetherRepo {
  constructor(private db: Db) {}
  async dates(coupleId: string): Promise<DateRow[]> {
    return (await this.db.query('SELECT id, kind, label, day::text AS day, yearly FROM couple_dates WHERE couple_id = $1 ORDER BY created_at', [coupleId]))
      .map(r => ({ id: r.id as string, kind: r.kind as DateKind, label: (r.label as string | null) ?? null, day: r.day as string, yearly: r.yearly as boolean }));
  }
  async upsertDate(coupleId: string, by: string, d: { kind: DateKind; label: string | null; day: string; yearly: boolean }) {
    if (d.kind !== 'custom') {
      const [u] = await this.db.query('UPDATE couple_dates SET day = $3, created_by = $4 WHERE couple_id = $1 AND kind = $2 RETURNING id', [coupleId, d.kind, d.day, by]);
      if (u) return u.id as string;
    }
    const [r] = await this.db.query('INSERT INTO couple_dates (couple_id, kind, label, day, yearly, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [coupleId, d.kind, d.label, d.day, d.yearly, by]);
    return r!.id as string;
  }
  async deleteDate(coupleId: string, id: string) { return (await this.db.query('DELETE FROM couple_dates WHERE couple_id = $1 AND id = $2 RETURNING id', [coupleId, id])).length > 0; }
  async remind(coupleId: string, ref: string, occurrence: string, daysBefore: number) {
    return (await this.db.query('INSERT INTO date_reminders (couple_id, ref, occurrence, days_before) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING ref', [coupleId, ref, occurrence, daysBefore])).length > 0;
  }
  async activeCouples() {
    return (await this.db.query('SELECT couple_id FROM couple_memberships WHERE left_at IS NULL GROUP BY couple_id HAVING count(*) = 2')).map(r => r.couple_id as string);
  }
  async answers(coupleId: string, day: string) {
    return (await this.db.query('SELECT user_id, question, body FROM daily_answers WHERE couple_id = $1 AND day = $2', [coupleId, day]))
      .map(r => ({ userId: r.user_id as string, question: Number(r.question), body: r.body as string }));
  }
  async answer(coupleId: string, day: string, userId: string, question: number, body: string) {
    const r = await this.db.query(`INSERT INTO daily_answers (couple_id, day, user_id, question, body) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (couple_id, day, user_id) DO UPDATE SET body = EXCLUDED.body RETURNING (xmax = 0) AS created`, [coupleId, day, userId, question, body]);
    return !!r[0]?.created;
  }
  async projects(coupleId: string): Promise<ProjectRow[]> {
    return (await this.db.query('SELECT * FROM couple_projects WHERE couple_id = $1 ORDER BY done_at IS NOT NULL, created_at DESC LIMIT 300', [coupleId]))
      .map(r => ({ id: r.id as string, text: r.text as string, createdBy: (r.created_by as string | null) ?? null, at: r.created_at as Date, doneAt: (r.done_at as Date | null) ?? null, doneBy: (r.done_by as string | null) ?? null }));
  }
  async addProject(coupleId: string, by: string, text: string, at: Date) {
    const [r] = await this.db.query('INSERT INTO couple_projects (couple_id, text, created_by, created_at) VALUES ($1,$2,$3,$4) RETURNING id', [coupleId, text, by, at]);
    return r!.id as string;
  }
  async toggleProject(coupleId: string, id: string, by: string, at: Date) {
    return (await this.db.query(`UPDATE couple_projects SET done_at = CASE WHEN done_at IS NULL THEN $4::timestamptz END, done_by = CASE WHEN done_at IS NULL THEN $3::uuid END
      WHERE couple_id = $1 AND id = $2 RETURNING id`, [coupleId, id, by, at])).length > 0;
  }
  async deleteProject(coupleId: string, id: string) { return (await this.db.query('DELETE FROM couple_projects WHERE couple_id = $1 AND id = $2 RETURNING id', [coupleId, id])).length > 0; }
}
