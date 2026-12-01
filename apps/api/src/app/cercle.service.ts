// Cercle conseil (docs/cercle-conseil.md, D-051) : échanges entre couples entiers, jamais en tête-à-tête.
// Règle 1 : les deux partenaires acceptent (et peuvent écrire) ; un retrait ferme le Cercle pour le couple.
// Règle 2 : un échange réunit au moins deux couples complets. Règle 3 : chaque partenaire lit tout.
// Règle 4 : un thème par échange. Règle 5 : rappel en cas de ton de séduction, Signaler, Bloquer ;
// signalé par 2 couples différents = exclusion du Cercle. Règle 6 : mise en relation acceptée des deux côtés,
// par langue, thème et étape de vie. Pas de numéro, d'e-mail ni de lien dans le Cercle (prénoms seulement).
import type { Repo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import type { Notify } from './push.service.ts';
import { actorContext } from './access.ts';
import { canWriteOrJoin } from '../../../../packages/shared/src/identity.ts';
import { THEMES, cercleOpen, checkGroup, matchScore, type CercleCouple, type LifeStage, type Theme } from '../../../../packages/shared/src/cercle.ts';

export const STAGES: readonly LifeStage[] = ['fiances', 'maries', 'avec_enfants', 'ensemble'];
export const MAX_OPEN_REQUESTS = 3;
export const REPORTING_COUPLES_TO_EXCLUDE = 2;
/** Un échange s'active quand au moins 3 personnes sur 4 ont accepté (règle « jamais en tête-à-tête »). */
export const ACCEPTS_TO_ACTIVATE = 3;
export const REASONS = ['seduction', 'insult', 'spam', 'danger', 'other'] as const;
export type Reason = typeof REASONS[number];

export interface CercleRequestRow { id: string; coupleId: string; theme: Theme; intro: string; at: Date; stage: LifeStage; names: string; proposed: string | null }
export interface CercleGroupRow { id: string; theme: Theme; closed: boolean; archived: boolean; active: boolean; others: string; last: { body: string; at: Date } | null; at: Date }
export interface CercleMsgRow { id: string; seq: number; groupId: string; senderId: string | null; coupleId: string; name: string; body: string; flagged: boolean; at: Date }

export interface CercleRepo {
  consents(coupleId: string): Promise<Set<string>>;
  setConsent(coupleId: string, userId: string, on: boolean): Promise<void>;
  banned(userIds: string[]): Promise<Set<string>>;
  ban(userId: string): Promise<void>;
  stage(coupleId: string): Promise<LifeStage | null>;
  setStage(coupleId: string, stage: LifeStage): Promise<void>;
  closeAllFor(coupleId: string, at: Date): Promise<void>;
  countOpenRequests(coupleId: string): Promise<number>;
  insertRequest(r: { coupleId: string; authorId: string; theme: Theme; intro: string; locale: string; at: Date }): Promise<string>;
  request(id: string): Promise<{ id: string; coupleId: string; theme: Theme; closed: boolean } | null>;
  requestAuthor(id: string): Promise<string | null>;
  closeRequest(id: string, coupleId: string, at: Date): Promise<void>;
  openRequests(locale: string, coupleId: string): Promise<CercleRequestRow[]>;
  myRequests(coupleId: string): Promise<{ id: string; theme: Theme; intro: string; at: Date; proposals: { id: string; names: string; stage: LifeStage; at: Date }[] }[]>;
  insertProposal(requestId: string, coupleId: string, authorId: string, at: Date): Promise<void>;
  proposal(id: string): Promise<{ id: string; coupleId: string; status: string; requestId: string; ownerId: string; theme: Theme } | null>;
  decline(id: string, at: Date): Promise<void>;
  createGroup(p: { proposalId: string; requestId: string; theme: Theme; couples: [string, string]; at: Date }): Promise<string>;
  myGroups(coupleId: string): Promise<CercleGroupRow[]>;
  membership(groupId: string, coupleId: string): Promise<{ theme: Theme; open: boolean; active: boolean } | null>;
  take(p: { requestId: string; takerCouple: string; accepters: string[]; at: Date }): Promise<string>;
  accept(groupId: string, userId: string, at: Date, needed: number): Promise<boolean>;
  accepts(groupId: string): Promise<string[]>;
  groupCouples(groupId: string): Promise<{ coupleId: string; names: string; left: boolean }[]>;
  messages(groupId: string, after: number): Promise<CercleMsgRow[]>;
  insertMessage(m: { groupId: string; senderId: string; coupleId: string; clientId: string; body: string; flagged: boolean; at: Date }): Promise<CercleMsgRow>;
  message(id: string): Promise<CercleMsgRow | null>;
  leaveGroup(groupId: string, coupleId: string, at: Date): Promise<void>;
  setArchived(groupId: string, coupleId: string, at: Date | null): Promise<void>;
  hide(groupId: string, coupleId: string, at: Date): Promise<void>;
  insertReport(r: { messageId: string; reporterId: string; reporterCoupleId: string; reportedUserId: string | null; reason: string; excerpt: string; at: Date }): Promise<boolean>;
  reporterCouplesAgainst(userId: string): Promise<number>;
  block(coupleId: string, other: string, at: Date): Promise<void>;
  isBlocked(a: string, b: string): Promise<boolean>;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");
const SEDUCTION = [
  'sexy', 'tu es belle', "t'es belle", 'tu es beau', "t'es beau", 'tu es mignonne', 'tu es charmante', 'tu me plais', 'je te veux', 'je pense a toi',
  'embrasser', 'bisous', 'bisou', 'calin', 'coquin', 'coquine', 'rien que nous deux', 'seul a seul', 'en prive', 'entre nous deux', 'envoie une photo', 'envoie-moi une photo', 'ton corps',
  "you're beautiful", 'you are beautiful', "you're hot", 'you are hot', 'kiss you', 'i want you', 'just the two of us', 'private chat', 'send a pic', 'send me a photo', 'your body', 'date me',
  '美女', '帅哥', '亲亲', '想你', '私聊', '单独见', '发照片', '约会',
];
const CONTACT = [/[\w.+-]+@[\w-]+\.[\w.]+/, /(?:\+?\d[\s.-]?){8,}/, /https?:\/\//i, /\bwww\./i];
/** Vérifie un texte du Cercle : coordonnées interdites ; ton de séduction = rappel des règles. */
export function screen(text: string): 'ok' | 'contact' | 'seduction' {
  if (CONTACT.some(r => r.test(text))) return 'contact';
  const t = norm(text);
  return SEDUCTION.some(w => t.includes(norm(w))) ? 'seduction' : 'ok';
}

type Ctx = { coupleId: string; members: string[]; c: CercleCouple; open: boolean; eligible: Map<string, boolean>; names: Map<string, string> };

export class CercleService {
  constructor(private d: { repo: Repo; cercle: CercleRepo; clock: Clock; isVerified: (id: string) => Promise<boolean>; notify?: Notify }) {}

  private async couple(coupleId: string, locale: string): Promise<Ctx> {
    const now = this.d.clock.now();
    const members = (await this.d.repo.activeMembers(coupleId)).map(m => m.userId);
    const eligible = new Map<string, boolean>(); const names = new Map<string, string>();
    for (const id of members) {
      const u = await this.d.repo.getUser(id);
      eligible.set(id, !!u && u.status === 'active' && canWriteOrJoin(await this.d.isVerified(id), u.createdAt, now));
      names.set(id, (u?.displayName ?? '').trim().split(/\s+/)[0] ?? '');
    }
    const banned = await this.d.cercle.banned(members);
    const c: CercleCouple = { coupleId, members, consents: await this.d.cercle.consents(coupleId), allCertified: members.every(m => eligible.get(m)), banned, locale, stage: (await this.d.cercle.stage(coupleId)) ?? 'ensemble' };
    return { coupleId, members, c, open: cercleOpen(c) && banned.size === 0, eligible, names };
  }
  private async me(userId: string) {
    const { user, coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('no_couple', 409);
    return { user, ...(await this.couple(coupleId, user.locale)) };
  }
  private async openMe(userId: string) {
    const x = await this.me(userId);
    if (x.c.banned.has(userId)) throw new AppError('cercle_banned', 403);
    if (!x.open) throw new AppError('cercle_closed', 409);
    return x;
  }

  async state(userId: string) {
    const x = await this.me(userId);
    const partner = x.members.find(m => m !== userId) ?? null;
    return {
      hasPartner: !!partner, open: x.open, stage: x.c.stage, banned: x.c.banned.has(userId), partnerBanned: !!partner && x.c.banned.has(partner),
      me: { consented: x.c.consents.has(userId), eligible: !!x.eligible.get(userId) },
      partner: partner ? { name: x.names.get(partner) ?? '', consented: x.c.consents.has(partner), eligible: !!x.eligible.get(partner) } : null,
      warned: (await this.d.cercle.reporterCouplesAgainst(userId)) >= 1,
    };
  }

  async consent(userId: string, on: boolean) {
    const x = await this.me(userId);
    if (on) {
      if (x.members.length !== 2) throw new AppError('no_partner', 409);
      if (x.c.banned.has(userId)) throw new AppError('cercle_banned', 403);
      if (!x.eligible.get(userId)) throw new AppError('certification_required', 403);
    }
    await this.d.cercle.setConsent(x.coupleId, userId, on);
    if (!on) await this.d.cercle.closeAllFor(x.coupleId, this.d.clock.now());
    return this.state(userId);
  }

  async setStage(userId: string, stage: LifeStage) {
    const x = await this.me(userId);
    await this.d.cercle.setStage(x.coupleId, stage);
    return this.state(userId);
  }

  async requests(userId: string) {
    const x = await this.openMe(userId);
    const rows = await this.d.cercle.openRequests(x.user.locale, x.coupleId);
    return rows
      .map(r => ({ id: r.id, mine: r.coupleId === x.coupleId, theme: r.theme, intro: r.intro, stage: r.stage, names: r.names, at: r.at.toISOString(), score: matchScore(x.c, { locale: x.user.locale, stage: r.stage }, r.theme, r.theme) }))
      .sort((a, b) => b.score - a.score || b.at.localeCompare(a.at));
  }

  async createRequest(userId: string, theme: Theme, intro: string) {
    const x = await this.openMe(userId);
    if (!THEMES.includes(theme)) throw new AppError('invalid_theme');
    const text = intro.trim();
    if (screen(text) === 'contact') throw new AppError('cercle_no_contact', 422);
    if (await this.d.cercle.countOpenRequests(x.coupleId) >= MAX_OPEN_REQUESTS) throw new AppError('cercle_too_many', 409);
    return { id: await this.d.cercle.insertRequest({ coupleId: x.coupleId, authorId: userId, theme, intro: text, locale: x.user.locale, at: this.d.clock.now() }) };
  }

  async closeRequest(userId: string, id: string) {
    const x = await this.me(userId);
    await this.d.cercle.closeRequest(id, x.coupleId, this.d.clock.now());
    return { ok: true };
  }

  /** Prendre une demande (après confirmation) : l'échange naît tout de suite entre les deux couples et la demande quitte le tableau. */
  async take(userId: string, requestId: string) {
    const x = await this.openMe(userId);
    const r = await this.d.cercle.request(requestId);
    if (!r || r.coupleId === x.coupleId || await this.d.cercle.isBlocked(x.coupleId, r.coupleId)) throw new AppError('not_found', 404);
    if (r.closed) throw new AppError('cercle_taken', 409);
    const owner = await this.couple(r.coupleId, x.user.locale);
    if (!owner.open) throw new AppError('cercle_unavailable', 409);
    const g = checkGroup([...x.members, ...owner.members], [x.c, owner.c]);
    if (!g.ok) throw new AppError(`cercle_${g.reason}`, 409);
    const author = await this.d.cercle.requestAuthor(r.id);
    const accepters = [userId, ...(author && owner.members.includes(author) ? [author] : [])];
    const groupId = await this.d.cercle.take({ requestId: r.id, takerCouple: x.coupleId, accepters, at: this.d.clock.now() });
    for (const m of owner.members) void this.d.notify?.(m, 'cercle_taken', userId, undefined, `/cercle/${groupId}`);
    return { groupId };
  }

  /** J'accepte cet échange : il s'active à partir de 3 accords sur 4. */
  async accept(userId: string, groupId: string) {
    const x = await this.openMe(userId);
    const m = await this.d.cercle.membership(groupId, x.coupleId);
    if (!m) throw new AppError('not_found', 404);
    if (!m.open) throw new AppError('cercle_group_closed', 409);
    if (await this.d.cercle.accept(groupId, userId, this.d.clock.now(), ACCEPTS_TO_ACTIVATE)) await this.toMembers(groupId, userId, 'cercle_active');
    return { ok: true };
  }

  async mine(userId: string) {
    const x = await this.me(userId);
    const requests = (await this.d.cercle.myRequests(x.coupleId)).map(r => ({ ...r, at: r.at.toISOString(), proposals: r.proposals.map(p => ({ ...p, at: p.at.toISOString() })) }));
    const groups = (await this.d.cercle.myGroups(x.coupleId)).map(g => ({ id: g.id, theme: g.theme, closed: g.closed, archived: g.archived, active: g.active, others: g.others, at: g.at.toISOString(), last: g.last ? { body: g.last.body.slice(0, 120), at: g.last.at.toISOString() } : null }));
    return { requests, groups };
  }

  async feed(userId: string, groupId: string, after = 0) {
    const x = await this.me(userId);
    const m = await this.d.cercle.membership(groupId, x.coupleId);
    if (!m) throw new AppError('not_found', 404);
    const couples = await this.d.cercle.groupCouples(groupId);
    const msgs = await this.d.cercle.messages(groupId, after);
    const acc = await this.d.cercle.accepts(groupId);
    return {
      id: groupId, theme: m.theme, open: m.open && x.open, active: m.active,
      accepts: { count: acc.length, needed: ACCEPTS_TO_ACTIVATE, me: acc.includes(userId) },
      couples: couples.map(c => ({ names: c.names, mine: c.coupleId === x.coupleId, left: c.left })),
      messages: msgs.map(z => ({ id: z.id, seq: z.seq, mine: z.senderId === userId, ownCouple: z.coupleId === x.coupleId, name: z.name, body: z.body, at: z.at.toISOString() })),
    };
  }

  async send(userId: string, groupId: string, input: { clientId: string; body: string; confirm?: boolean | undefined }) {
    const x = await this.openMe(userId);
    const m = await this.d.cercle.membership(groupId, x.coupleId);
    if (!m) throw new AppError('not_found', 404);
    if (!m.open) throw new AppError('cercle_group_closed', 409);
    if (!m.active) throw new AppError('cercle_pending', 409);
    const present = (await this.d.cercle.groupCouples(groupId)).filter(c => !c.left);
    const ctxs = [x.c, ...(await Promise.all(present.filter(c => c.coupleId !== x.coupleId).map(c => this.couple(c.coupleId, x.user.locale)))).map(o => o.c)];
    const g = checkGroup(ctxs.flatMap(c => [...c.members]), ctxs);
    if (!g.ok) throw new AppError(`cercle_${g.reason}`, 409);
    const body = input.body.trim();
    const v = screen(body);
    if (v === 'contact') throw new AppError('cercle_no_contact', 422);
    if (v === 'seduction' && !input.confirm) throw new AppError('cercle_reminder', 422);
    const row = await this.d.cercle.insertMessage({ groupId, senderId: userId, coupleId: x.coupleId, clientId: input.clientId, body, flagged: v === 'seduction', at: this.d.clock.now() });
    void this.toMembers(groupId, userId, 'cercle_message', body);
    return { id: row.id, seq: row.seq, mine: true, ownCouple: true, name: x.names.get(userId) ?? '', body: row.body, at: row.at.toISOString() };
  }

  /** Prévient les autres membres présents d'un échange. */
  private async toMembers(groupId: string, fromUserId: string, kind: 'cercle_message' | 'cercle_active', text?: string) {
    if (!this.d.notify) return;
    try {
      for (const c of (await this.d.cercle.groupCouples(groupId)).filter(c => !c.left))
        for (const m of await this.d.repo.activeMembers(c.coupleId)) if (m.userId !== fromUserId || kind === 'cercle_active') void this.d.notify(m.userId, kind, fromUserId, text, `/cercle/${groupId}`);
    } catch { /* jamais bloquant */ }
  }

  async leave(userId: string, groupId: string) {
    const x = await this.me(userId);
    if (!await this.d.cercle.membership(groupId, x.coupleId)) throw new AppError('not_found', 404);
    await this.d.cercle.leaveGroup(groupId, x.coupleId, this.d.clock.now());
    return { ok: true };
  }

  /** Ranger un échange à part (ou le ressortir), pour le couple seulement. */
  async archive(userId: string, groupId: string, on: boolean) {
    const x = await this.me(userId);
    if (!await this.d.cercle.membership(groupId, x.coupleId)) throw new AppError('not_found', 404);
    await this.d.cercle.setArchived(groupId, x.coupleId, on ? this.d.clock.now() : null);
    return { ok: true };
  }

  /** Supprimer un échange de sa liste : le couple le quitte ; effacé pour de bon quand tous l'ont supprimé. */
  async remove(userId: string, groupId: string) {
    const x = await this.me(userId);
    if (!await this.d.cercle.membership(groupId, x.coupleId)) throw new AppError('not_found', 404);
    await this.d.cercle.hide(groupId, x.coupleId, this.d.clock.now());
    return { ok: true };
  }

  private async visibleOther(userId: string, messageId: string) {
    const x = await this.me(userId);
    const m = await this.d.cercle.message(messageId);
    if (!m || !await this.d.cercle.membership(m.groupId, x.coupleId)) throw new AppError('not_found', 404);
    if (m.coupleId === x.coupleId) throw new AppError('own_message');
    return { x, m };
  }

  async report(userId: string, messageId: string, reason: Reason) {
    const { x, m } = await this.visibleOther(userId, messageId);
    const added = await this.d.cercle.insertReport({ messageId, reporterId: userId, reporterCoupleId: x.coupleId, reportedUserId: m.senderId, reason, excerpt: m.body.slice(0, 500), at: this.d.clock.now() });
    if (added && m.senderId && await this.d.cercle.reporterCouplesAgainst(m.senderId) >= REPORTING_COUPLES_TO_EXCLUDE) {
      await this.d.cercle.ban(m.senderId);
      await this.d.cercle.closeAllFor(m.coupleId, this.d.clock.now());
    }
    return { duplicate: !added, help: reason === 'danger' };
  }

  async block(userId: string, messageId: string) {
    const { x, m } = await this.visibleOther(userId, messageId);
    await this.d.cercle.block(x.coupleId, m.coupleId, this.d.clock.now());
    return { ok: true };
  }
}
