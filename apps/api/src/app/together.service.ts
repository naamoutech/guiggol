// Vie à deux (D-060) : « ensemble depuis » et dates importantes (avec rappels 7 jours avant et le jour même),
// question du jour (réponses dévoilées quand les deux ont répondu, sans série à tenir), et nos projets.
import type { Repo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';
import type { Notify } from './push.service.ts';
import { questionIndex } from '../../../../packages/shared/src/questions.ts';

export type DateKind = 'together' | 'wedding' | 'custom';
export interface DateRow { id: string; kind: DateKind; label: string | null; day: string; yearly: boolean }
export interface ProjectRow { id: string; text: string; createdBy: string | null; at: Date; doneAt: Date | null; doneBy: string | null }
export interface TogetherRepo {
  dates(coupleId: string): Promise<DateRow[]>;
  upsertDate(coupleId: string, by: string, d: { kind: DateKind; label: string | null; day: string; yearly: boolean }): Promise<string>;
  deleteDate(coupleId: string, id: string): Promise<boolean>;
  remind(coupleId: string, ref: string, occurrence: string, daysBefore: number): Promise<boolean>;
  activeCouples(): Promise<string[]>;
  answers(coupleId: string, day: string): Promise<{ userId: string; question: number; body: string }[]>;
  answer(coupleId: string, day: string, userId: string, question: number, body: string): Promise<boolean>;
  projects(coupleId: string): Promise<ProjectRow[]>;
  addProject(coupleId: string, by: string, text: string, at: Date): Promise<string>;
  toggleProject(coupleId: string, id: string, by: string, at: Date): Promise<boolean>;
  deleteProject(coupleId: string, id: string): Promise<boolean>;
  cards(coupleId: string): Promise<CardRow[]>;
  addCard(c: { coupleId: string; senderId: string; clientId: string; template: number; message: string; at: Date }): Promise<{ id: string; created: boolean }>;
  deleteCard(coupleId: string, id: string, senderId: string): Promise<boolean>;
  seeCards(coupleId: string, viewerId: string, at: Date): Promise<void>;
}
export interface CardRow { id: string; senderId: string | null; template: number; message: string; at: Date; seenAt: Date | null }

const DAY = 86400_000;
export const REMIND_DAYS = [7, 0] as const;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const first = (n: string | undefined) => (n ?? '').trim().split(/\s+/)[0] ?? '';

/** Prochaine occurrence (AAAA-MM-JJ) d'une date annuelle à partir d'aujourd'hui ; le 29 février devient le 28 hors année bissextile. */
export function nextOccurrence(day: string, today: string, yearly: boolean): string | null {
  if (!yearly) return day >= today ? day : null;
  const [, m, d] = day.split('-').map(Number) as [number, number, number];
  const y0 = Number(today.slice(0, 4));
  for (const y of [y0, y0 + 1]) {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const dd = m === 2 && d === 29 && !leap ? 28 : d;
    const s = `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    if (s >= today) return s;
  }
  return null;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export class TogetherService {
  constructor(private d: { repo: Repo; together: TogetherRepo; clock: Clock; isVerified: (id: string) => Promise<boolean>; notify?: Notify }) {}

  private async ctx(userId: string) {
    const { user, coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('no_couple', 409);
    const members = await this.d.repo.activeMembers(coupleId);
    const partnerId = members.find(m => m.userId !== userId)?.userId ?? null;
    return { user, coupleId, partnerId, members: members.map(m => m.userId) };
  }

  /** Dates du couple + anniversaires des deux partenaires, triées par prochaine occurrence. */
  private async upcoming(coupleId: string, members: string[], today: string) {
    const out: { ref: string; kind: string; label: string | null; userId?: string; day: string; next: string; daysLeft: number; years: number | null }[] = [];
    for (const r of await this.d.together.dates(coupleId)) {
      const yearly = r.kind === 'custom' ? r.yearly : true;
      const next = nextOccurrence(r.day, today, yearly); if (!next) continue;
      out.push({ ref: r.id, kind: r.kind, label: r.label, day: r.day, next, daysLeft: daysBetween(today, next), years: yearly ? Number(next.slice(0, 4)) - Number(r.day.slice(0, 4)) : null });
    }
    for (const id of members) {
      const u = await this.d.repo.getUser(id); if (!u?.birthDate) continue;
      const next = nextOccurrence(u.birthDate, today, true); if (!next) continue;
      out.push({ ref: `birthday:${id}`, kind: 'birthday', label: first(u.displayName), userId: id, day: u.birthDate.slice(5), next, daysLeft: daysBetween(today, next), years: null });
    }
    return out.sort((a, b) => a.daysLeft - b.daysLeft);
  }

  async overview(userId: string) {
    const c = await this.ctx(userId);
    const today = iso(this.d.clock.now());
    const dates = await this.d.together.dates(c.coupleId);
    const together = dates.find(x => x.kind === 'together') ?? null;
    return {
      together: together ? { id: together.id, day: together.day, days: daysBetween(together.day, today) } : null,
      dates: dates.filter(x => x.kind !== 'together').map(x => ({ id: x.id, kind: x.kind, label: x.label, day: x.day, yearly: x.kind === 'custom' ? x.yearly : true })),
      upcoming: (await this.upcoming(c.coupleId, c.members, today)).map(x => ({ ...x, mine: x.userId === userId, userId: undefined })),
    };
  }

  async setDate(userId: string, input: { kind: DateKind; label?: string | undefined; day: string; yearly?: boolean | undefined }) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    const today = iso(this.d.clock.now());
    if (input.kind === 'together' && input.day > today) throw new AppError('invalid_day');
    const label = input.kind === 'custom' ? (input.label ?? '').trim() : null;
    if (input.kind === 'custom' && !label) throw new AppError('invalid_label');
    await this.d.together.upsertDate(c.coupleId, userId, { kind: input.kind, label, day: input.day, yearly: input.kind === 'custom' ? input.yearly ?? true : true });
    return this.overview(userId);
  }

  async deleteDate(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.together.deleteDate(c.coupleId, id)) throw new AppError('not_found', 404);
    return this.overview(userId);
  }

  /** Rappels (tâche horaire) : 7 jours avant et le jour même, une seule fois, aux deux partenaires. */
  async sendReminders() {
    const now = this.d.clock.now();
    if (now.getUTCHours() < 7 || !this.d.notify) return 0;
    const today = iso(now); let n = 0;
    for (const coupleId of await this.d.together.activeCouples()) {
      const members = (await this.d.repo.activeMembers(coupleId)).map(m => m.userId);
      for (const x of await this.upcoming(coupleId, members, today)) {
        if (!(REMIND_DAYS as readonly number[]).includes(x.daysLeft)) continue;
        if (!await this.d.together.remind(coupleId, x.ref, x.next, x.daysLeft)) continue;
        for (const m of members) {
          if (x.kind === 'birthday' && x.userId === m && x.daysLeft > 0) continue; // pas de rappel « dans 7 jours » pour son propre anniversaire
          void this.d.notify(m, x.daysLeft === 0 ? 'date_today' : 'date_soon', null, JSON.stringify({ kind: x.kind, label: x.label, self: x.userId === m, years: x.years }), '/dates');
          n++;
        }
      }
    }
    return n;
  }

  async daily(userId: string) {
    const c = await this.ctx(userId);
    const day = iso(this.d.clock.now());
    const answers = await this.d.together.answers(c.coupleId, day);
    const mine = answers.find(a => a.userId === userId) ?? null;
    const theirs = answers.find(a => a.userId === c.partnerId) ?? null;
    return { day, question: questionIndex(c.coupleId, day), mine: mine?.body ?? null, partner: c.partnerId ? { answered: !!theirs, body: mine && theirs ? theirs.body : null } : null };
  }

  async answer(userId: string, body: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const text = body.trim(); if (!text) throw new AppError('invalid_body');
    const day = iso(this.d.clock.now());
    if (await this.d.together.answer(c.coupleId, day, userId, questionIndex(c.coupleId, day), text)) void this.d.notify?.(c.partnerId, 'daily', userId, undefined, '/accueil');
    return this.daily(userId);
  }

  async projects(userId: string) {
    const c = await this.ctx(userId);
    return (await this.d.together.projects(c.coupleId)).map(p => ({ id: p.id, text: p.text, mine: p.createdBy === userId, at: p.at.toISOString(), done: !!p.doneAt, doneAt: p.doneAt?.toISOString() ?? null, doneByMe: p.doneBy === userId }));
  }
  async addProject(userId: string, text: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    const t = text.trim(); if (!t) throw new AppError('invalid_text');
    await this.d.together.addProject(c.coupleId, userId, t, this.d.clock.now());
    return this.projects(userId);
  }
  async toggleProject(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.together.toggleProject(c.coupleId, id, userId, this.d.clock.now())) throw new AppError('not_found', 404);
    return this.projects(userId);
  }
  /** Cartes souvenir : un modèle et un message, envoyés au partenaire (pas de photo). */
  async cards(userId: string) {
    const c = await this.ctx(userId);
    const names = new Map<string, string>();
    for (const m of c.members) names.set(m, first((await this.d.repo.getUser(m))?.displayName));
    const list = (await this.d.together.cards(c.coupleId)).map(x => ({ id: x.id, template: x.template, message: x.message, at: x.at.toISOString(), mine: x.senderId === userId, from: x.senderId ? names.get(x.senderId) ?? '' : '', unseen: x.senderId !== userId && !x.seenAt }));
    await this.d.together.seeCards(c.coupleId, userId, this.d.clock.now());
    return list;
  }
  async sendCard(userId: string, input: { clientId: string; template: number; message: string }) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const text = input.message.trim(); if (!text) throw new AppError('invalid_message');
    const r = await this.d.together.addCard({ coupleId: c.coupleId, senderId: userId, clientId: input.clientId, template: input.template, message: text, at: this.d.clock.now() });
    if (r.created) void this.d.notify?.(c.partnerId, 'card', userId, undefined, '/souvenirs');
    return { id: r.id };
  }
  async deleteCard(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.together.deleteCard(c.coupleId, id, userId)) throw new AppError('not_found', 404);
    return { ok: true };
  }

  async deleteProject(userId: string, id: string) {
    const c = await this.ctx(userId);
    if (!await this.d.together.deleteProject(c.coupleId, id)) throw new AppError('not_found', 404);
    return this.projects(userId);
  }
}
