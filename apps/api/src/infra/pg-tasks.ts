// Adaptateur PostgreSQL des tâches (migration 0024).
import type { TaskRow, TasksRepo } from '../app/tasks.service.ts';
import type { Db, Param, Row } from './pg.ts';

const toTask = (r: Row): TaskRow => ({
  id: r.id as string, coupleId: r.couple_id as string, title: r.title as string, notes: (r.notes as string | null) ?? null,
  priority: r.priority as TaskRow['priority'], assigneeId: (r.assignee_id as string | null) ?? null, dueAt: (r.due_at as Date | null) ?? null,
  remindMinutes: Number(r.remind_minutes), status: r.status as TaskRow['status'], createdBy: (r.created_by as string | null) ?? null,
  createdAt: r.created_at as Date, doneAt: (r.done_at as Date | null) ?? null,
});
const COLS: Record<string, string> = { title: 'title', notes: 'notes', priority: 'priority', assigneeId: 'assignee_id', dueAt: 'due_at', remindMinutes: 'remind_minutes', status: 'status', doneAt: 'done_at' };

export class PgTasksRepo implements TasksRepo {
  constructor(private db: Db) {}
  async list(coupleId: string) { return (await this.db.query('SELECT * FROM couple_tasks WHERE couple_id = $1 ORDER BY created_at DESC LIMIT 500', [coupleId])).map(toTask); }
  async get(coupleId: string, id: string) { const [r] = await this.db.query('SELECT * FROM couple_tasks WHERE couple_id = $1 AND id = $2', [coupleId, id]); return r ? toTask(r) : null; }
  async insert(t: Omit<TaskRow, 'id' | 'createdAt' | 'doneAt' | 'status'>) {
    const [r] = await this.db.query(`INSERT INTO couple_tasks (couple_id, title, notes, priority, assignee_id, due_at, remind_minutes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [t.coupleId, t.title, t.notes, t.priority, t.assigneeId, t.dueAt, t.remindMinutes, t.createdBy]);
    return r!.id as string;
  }
  async update(coupleId: string, id: string, patch: Partial<TaskRow>, resetReminder: boolean) {
    const sets: string[] = []; const vals: Param[] = [coupleId, id];
    for (const [k, v] of Object.entries(patch)) { const col = COLS[k]; if (!col) continue; vals.push(v as Param); sets.push(`${col} = $${vals.length}`); }
    if (resetReminder) sets.push('reminded_at = NULL');
    sets.push('updated_at = now()');
    return (await this.db.query(`UPDATE couple_tasks SET ${sets.join(', ')} WHERE couple_id = $1 AND id = $2 RETURNING id`, vals)).length > 0;
  }
  async remove(coupleId: string, id: string) { return (await this.db.query('DELETE FROM couple_tasks WHERE couple_id = $1 AND id = $2 RETURNING id', [coupleId, id])).length > 0; }
  async due(now: Date) {
    return (await this.db.query(`SELECT * FROM couple_tasks WHERE status <> 'done' AND reminded_at IS NULL AND due_at IS NOT NULL
      AND due_at - make_interval(mins => remind_minutes) <= $1 AND due_at > $1::timestamptz - interval '1 day' LIMIT 200`, [now])).map(toTask);
  }
  async markReminded(id: string, at: Date) { return (await this.db.query('UPDATE couple_tasks SET reminded_at = $2 WHERE id = $1 AND reminded_at IS NULL RETURNING id', [id, at])).length > 0; }
}
