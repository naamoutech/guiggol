// Tâches du couple (D-075) : identifier, prioriser, assigner, planifier, suivre.
// Rappel par notification (même écran verrouillé) à l'échéance ou avant, une seule fois par échéance.
import type { Repo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';
import type { Notify } from './push.service.ts';

export type Priority = 'high' | 'medium' | 'low';
export type Status = 'todo' | 'doing' | 'done';
export type Assign = 'me' | 'partner' | 'both';
export const REMINDS = [0, 10, 60, 1440] as const;
export interface TaskRow { id: string; coupleId: string; title: string; notes: string | null; priority: Priority; assigneeId: string | null; dueAt: Date | null; remindMinutes: number; status: Status; createdBy: string | null; createdAt: Date; doneAt: Date | null }
export interface TaskInput { title: string; notes?: string | null | undefined; priority?: Priority | undefined; assign?: Assign | undefined; dueAt?: string | null | undefined; remindMinutes?: number | undefined }
export interface TasksRepo {
  list(coupleId: string): Promise<TaskRow[]>;
  get(coupleId: string, id: string): Promise<TaskRow | null>;
  insert(t: Omit<TaskRow, 'id' | 'createdAt' | 'doneAt' | 'status'>): Promise<string>;
  update(coupleId: string, id: string, patch: Partial<Pick<TaskRow, 'title' | 'notes' | 'priority' | 'assigneeId' | 'dueAt' | 'remindMinutes' | 'status' | 'doneAt'>>, resetReminder: boolean): Promise<boolean>;
  remove(coupleId: string, id: string): Promise<boolean>;
  due(now: Date): Promise<TaskRow[]>;
  markReminded(id: string, at: Date): Promise<boolean>;
}

const PRI: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export class TasksService {
  constructor(private d: { repo: Repo; tasks: TasksRepo; clock: Clock; isVerified: (id: string) => Promise<boolean>; notify?: Notify }) {}

  private async ctx(userId: string) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('no_couple', 409);
    const members = (await this.d.repo.activeMembers(coupleId)).map(m => m.userId);
    return { coupleId, members, partnerId: members.find(m => m !== userId) ?? null };
  }
  private assignee(a: Assign | undefined, userId: string, partnerId: string | null) {
    if (a === 'partner') { if (!partnerId) throw new AppError('no_partner', 409); return partnerId; }
    return a === 'me' ? userId : null;
  }
  private due(s: string | null | undefined) {
    if (s === undefined) return undefined; if (s === null || s === '') return null;
    const d = new Date(s); if (Number.isNaN(d.getTime())) throw new AppError('invalid_dueAt'); return d;
  }

  async list(userId: string) {
    const c = await this.ctx(userId);
    const now = this.d.clock.now().getTime();
    return (await this.d.tasks.list(c.coupleId))
      .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || PRI[a.priority] - PRI[b.priority] || (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) || b.createdAt.getTime() - a.createdAt.getTime())
      .map(t => ({
        id: t.id, title: t.title, notes: t.notes, priority: t.priority, status: t.status,
        assign: t.assigneeId === null ? 'both' : t.assigneeId === userId ? 'me' : 'partner',
        dueAt: t.dueAt?.toISOString() ?? null, remindMinutes: t.remindMinutes,
        overdue: t.status !== 'done' && !!t.dueAt && t.dueAt.getTime() < now,
        mine: t.createdBy === userId, doneAt: t.doneAt?.toISOString() ?? null,
      }));
  }

  async create(userId: string, input: TaskInput) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    const title = input.title.trim(); if (!title) throw new AppError('invalid_title');
    const assigneeId = this.assignee(input.assign, userId, c.partnerId);
    await this.d.tasks.insert({ coupleId: c.coupleId, title, notes: input.notes?.trim() || null, priority: input.priority ?? 'medium', assigneeId, dueAt: this.due(input.dueAt) ?? null, remindMinutes: input.remindMinutes ?? 0, createdBy: userId });
    if (c.partnerId && (assigneeId === c.partnerId || assigneeId === null)) void this.d.notify?.(c.partnerId, 'task_assigned', userId, title, '/taches');
    return this.list(userId);
  }

  async update(userId: string, id: string, input: { title?: string | undefined; notes?: string | null | undefined; priority?: Priority | undefined; assign?: Assign | undefined; dueAt?: string | null | undefined; remindMinutes?: number | undefined; status?: Status | undefined }) {
    const c = await this.ctx(userId);
    const cur = await this.d.tasks.get(c.coupleId, id); if (!cur) throw new AppError('not_found', 404);
    const patch: Parameters<TasksRepo['update']>[2] = {};
    if (input.title !== undefined) { const t = input.title.trim(); if (!t) throw new AppError('invalid_title'); patch.title = t; }
    if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
    if (input.priority) patch.priority = input.priority;
    if (input.assign) patch.assigneeId = this.assignee(input.assign, userId, c.partnerId);
    const due = this.due(input.dueAt); if (due !== undefined) patch.dueAt = due;
    if (input.remindMinutes !== undefined) patch.remindMinutes = input.remindMinutes;
    if (input.status) { patch.status = input.status; patch.doneAt = input.status === 'done' ? this.d.clock.now() : null; }
    await this.d.tasks.update(c.coupleId, id, patch, due !== undefined || input.remindMinutes !== undefined || (input.status !== undefined && input.status !== 'done'));
    if (patch.assigneeId && patch.assigneeId !== cur.assigneeId && patch.assigneeId === c.partnerId) void this.d.notify?.(c.partnerId, 'task_assigned', userId, patch.title ?? cur.title, '/taches');
    if (input.status === 'done' && cur.status !== 'done' && c.partnerId) void this.d.notify?.(c.partnerId, 'task_done', userId, cur.title, '/taches');
    return this.list(userId);
  }

  async remove(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.tasks.remove(c.coupleId, id)) throw new AppError('not_found', 404);
    return this.list(userId);
  }

  /** Tâche de fond (chaque minute) : rappels arrivés à échéance, à la personne assignée ou aux deux. */
  async sendReminders() {
    if (!this.d.notify) return 0;
    const now = this.d.clock.now(); let n = 0;
    for (const t of await this.d.tasks.due(now)) {
      if (!await this.d.tasks.markReminded(t.id, now)) continue;
      const to = t.assigneeId ? [t.assigneeId] : (await this.d.repo.activeMembers(t.coupleId)).map(m => m.userId);
      for (const u of to) { void this.d.notify(u, 'task_due', null, t.title, '/taches'); n++; }
    }
    return n;
  }
}
