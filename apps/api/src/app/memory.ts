// Adaptateurs en mémoire pour les tests (aucune donnée persistée).
import type { Repo, User, Channel, CodeRow, SessionRow, CoupleRow, Membership, InvitationRow, VerificationRow, PasswordHasher, CodeSender, Clock, Ids } from './ports.ts';
import { AppError, type AuditEvent, type OAuthProvider } from './ports.ts';
import { assertSafeAudit } from './audit.ts';
import { sha256, safeEqual } from '../core/crypto.ts';

export class MemoryRepo implements Repo {
  users = new Map<string, User>(); pw = new Map<string, string>();
  /** Clé : la valeur, ou « id|valeur » pour le canal en attente d'un changement. */
  channels = new Map<string, Channel>();
  codes: CodeRow[] = []; sessions: SessionRow[] = []; couples: CoupleRow[] = []; members: Membership[] = [];
  invitations: InvitationRow[] = []; verifs: VerificationRow[] = []; spend = new Map<string, number>();
  async insertUser(u: User) { this.users.set(u.id, { ...u }); }
  async getUser(id: string) { return this.users.get(id) ?? null; }
  async updateUser(id: string, p: Partial<User>) { const u = this.users.get(id); if (u) Object.assign(u, p); }
  async findChannel(v: string) { return this.channels.get(v) ?? [...this.channels.values()].find(c => c.value === v) ?? null; }
  async channelsOf(uid: string) { return [...this.channels.values()].filter(c => c.userId === uid); }
  async setPendingChannel(uid: string, kind: Channel['kind'], value: string) {
    for (const [k, c] of this.channels) if (c.userId === uid && c.kind === kind && !c.verifiedAt) this.channels.delete(k);
    this.channels.set(`${uid}|${value}`, { userId: uid, kind, value, verifiedAt: null });
  }
  async promoteChannel(uid: string, value: string, at: Date) {
    const pending = this.channels.get(`${uid}|${value}`);
    if (!pending) throw new AppError('no_active_code');
    if ([...this.channels.values()].some(c => c.value === value && c.verifiedAt && c.userId !== uid)) throw new AppError('channel_taken', 409);
    let old: string | null = null;
    for (const [k, c] of this.channels) if (c.userId === uid && c.kind === pending.kind && c.verifiedAt) { old = c.value; this.channels.delete(k); }
    this.channels.delete(`${uid}|${value}`);
    if (this.channels.get(value)?.userId !== uid && this.channels.has(value)) this.channels.set(`${this.channels.get(value)!.userId}|${value}`, this.channels.get(value)!);
    this.channels.set(value, { ...pending, verifiedAt: at });
    return old;
  }
  async upsertChannel(c: Channel) {
    const other = [...this.channels.values()].find(x => x.value === c.value && x.userId !== c.userId && x.verifiedAt);
    if (other && c.verifiedAt) throw new AppError('channel_taken', 409);
    this.channels.set(c.value, { ...c });
  }
  async setPassword(id: string, h: string) { if (!h.startsWith('$argon2id$')) throw new Error('Argon2id exigé'); this.pw.set(id, h); }
  async getPassword(id: string) { return this.pw.get(id) ?? null; }
  async insertCode(c: CodeRow) { this.codes.push({ ...c }); }
  async activeCode(v: string, p: CodeRow['purpose'], uid?: string) { return [...this.codes].reverse().find(c => c.channelValue === v && c.purpose === p && !c.consumedAt && (!uid || c.userId === uid)) ?? null; }
  async updateCode(id: string, p: Partial<CodeRow>) { const c = this.codes.find(x => x.id === id); if (c) Object.assign(c, p); }
  async insertSession(s: SessionRow) { this.sessions.push({ ...s }); }
  async sessionByHash(h: Buffer) { return this.sessions.find(s => safeEqual(s.tokenHash, h)) ?? null; }
  async revokeSession(id: string, at: Date) { const s = this.sessions.find(x => x.id === id); if (s) s.revokedAt = at; }
  async sessionsOf(uid: string) { return this.sessions.filter(s => s.userId === uid); }
  async insertCouple(c: CoupleRow) { this.couples.push({ ...c }); }
  async activeMembership(uid: string) { return this.members.find(m => m.userId === uid && !m.leftAt) ?? null; }
  async activeMembers(cid: string) { return this.members.filter(m => m.coupleId === cid && !m.leftAt); }
  async addMember(m: Membership) {
    if ((await this.activeMembers(m.coupleId)).length >= 2) throw new AppError('couple_full', 409);
    if (await this.activeMembership(m.userId)) throw new AppError('already_in_couple', 409);
    this.members.push({ ...m });
  }
  async insertInvitation(i: InvitationRow) { this.invitations.push({ ...i }); }
  async invitationByHash(h: Buffer) { return this.invitations.find(i => safeEqual(i.tokenHash, h)) ?? null; }
  async markInvitationAccepted(id: string, at: Date) { const i = this.invitations.find(x => x.id === id); if (i) i.acceptedAt = at; }
  async verifications() { return this.verifs; }
  async insertVerification(v: VerificationRow) { if (!v.imageDeletedAt) throw new Error('photo non supprimée'); this.verifs.push({ ...v }); }
  async addOtpSpend(m: string, micros: number) { const n = (this.spend.get(m) ?? 0) + micros; this.spend.set(m, n); return n; }
  async otpSpend(m: string) { return this.spend.get(m) ?? 0; }
  oauth = new Map<string, string>(); auditLog: AuditEvent[] = [];
  async oauthUser(p: OAuthProvider, sub: string) { return this.oauth.get(`${p}|${sub}`) ?? null; }
  async linkOAuth(uid: string, p: OAuthProvider, sub: string) {
    if (this.oauth.has(`${p}|${sub}`) || [...this.oauth.entries()].some(([k, v]) => v === uid && k.startsWith(p + '|'))) throw new AppError('oauth_already_linked', 409);
    this.oauth.set(`${p}|${sub}`, uid);
  }
  async audit(e: AuditEvent) { assertSafeAudit(e); this.auditLog.push({ ...e }); }
}

/** Hacheur factice au format Argon2id pour les tests (le vrai utilisera le paquet argon2). */
export const fakeHasher: PasswordHasher = {
  async hash(pw) { return '$argon2id$test$' + sha256('sel' + pw).toString('hex'); },
  async verify(stored, pw) { return stored === '$argon2id$test$' + sha256('sel' + pw).toString('hex'); },
};

export class CapturingSender implements CodeSender {
  sent: { kind: 'email' | 'whatsapp'; to: string; code: string }[] = [];
  notices: { kind: 'email' | 'whatsapp'; to: string; notice: string }[] = [];
  async notice(kind: 'email' | 'whatsapp', to: string, notice: string) { this.notices.push({ kind, to, notice }); return { costMicros: kind === 'whatsapp' ? this.whatsappCostMicros : 0 }; }
  constructor(private whatsappCostMicros = 25_000) {}
  async send(kind: 'email' | 'whatsapp', to: string, code: string) { this.sent.push({ kind, to, code }); return { costMicros: kind === 'whatsapp' ? this.whatsappCostMicros : 0 }; }
  last() { const s = this.sent[this.sent.length - 1]; if (!s) throw new Error('aucun envoi'); return s; }
}

export class TestClock implements Clock { constructor(public t: Date) {} now() { return new Date(this.t); } advance(ms: number) { this.t = new Date(this.t.getTime() + ms); } }
export class SeqIds implements Ids { private n = 0; next() { this.n++; return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`; } }

import type { DataRepo, ResourceRow, ShareRow, MessageRow, ReceiptRow, SyncEventRow, Prefs } from './ports.ts';

/** Données des phases 2 à 5 en mémoire ; reprend les règles de la base (doublons, membres, suppression). */
export class MemoryData implements DataRepo {
  resources: ResourceRow[] = []; shares: ShareRow[] = []; messages: MessageRow[] = []; receipts: ReceiptRow[] = []; events: SyncEventRow[] = [];
  private seq = 0; private evSeq = 0; private convs = new Map<string, string>(); private pf = new Map<string, Prefs>();
  constructor(private repo: MemoryRepo) {}
  async insertResource(r: ResourceRow) { this.resources.push({ ...r }); }
  async getResource(id: string) { return this.resources.find(r => r.id === id) ?? null; }
  async updateResource(id: string, p: Partial<ResourceRow>) { const r = this.resources.find(x => x.id === id); if (r) Object.assign(r, p); }
  async resourcesOf(o: string) { return this.resources.filter(r => r.ownerId === o); }
  async insertShare(s: ShareRow) {
    const r = await this.getResource(s.resourceId);
    if (!r || r.ownerId !== s.grantedBy) throw new AppError('forbidden', 403);
    const m = await this.repo.activeMembership(s.grantedBy);
    if (!m || m.coupleId !== s.coupleId) throw new AppError('forbidden', 403);
    this.shares.push({ ...s });
  }
  async activeShares(rid: string) { return this.shares.filter(s => s.resourceId === rid && !s.revokedAt); }
  async sharesToCouple(cid: string) { return this.shares.filter(s => s.coupleId === cid); }
  async revokeShare(id: string, at: Date) { const s = this.shares.find(x => x.id === id); if (s && !s.revokedAt) s.revokedAt = at; }
  async conversationOf(cid: string) { let c = this.convs.get(cid); if (!c) { c = 'conv-' + cid; this.convs.set(cid, c); } return c; }
  async insertMessage(m: Omit<MessageRow, 'seq'>) {
    if (this.messages.some(x => x.conversationId === m.conversationId && x.senderId === m.senderId && x.clientMessageId === m.clientMessageId)) throw new AppError('duplicate', 409);
    const cid = [...this.convs.entries()].find(([, v]) => v === m.conversationId)?.[0];
    const mem = cid ? await this.repo.activeMembership(m.senderId) : null;
    if (!mem || mem.coupleId !== cid) throw new AppError('forbidden', 403);
    const row = { ...m, seq: ++this.seq }; this.messages.push(row); return row;
  }
  async messageByClientId(c: string, s: string, k: string) { return this.messages.find(m => m.conversationId === c && m.senderId === s && m.clientMessageId === k) ?? null; }
  async messagesAfter(c: string, after: number, lim: number) { return this.messages.filter(m => m.conversationId === c && m.seq > after).sort((a, b) => a.seq - b.seq).slice(0, lim); }
  async messagesBefore(c: string, before: number, lim: number) { return this.messages.filter(m => m.conversationId === c && m.seq < before).sort((a, b) => a.seq - b.seq).slice(-lim); }
  async getMessage(id: string) { return this.messages.find(m => m.id === id) ?? null; }
  async deleteMessagesOf(uid: string, at: Date) { let n = 0; for (const m of this.messages) if (m.senderId === uid && !m.deletedAt) { m.deletedAt = at; m.body = ''; n++; } return n; }
  async upsertReceipt(r: ReceiptRow) {
    if (r.readAt && !r.deliveredAt) throw new Error('« lu » impossible sans « livré »');
    const i = this.receipts.findIndex(x => x.messageId === r.messageId && x.userId === r.userId);
    if (i >= 0) this.receipts[i] = { ...r }; else this.receipts.push({ ...r });
  }
  async receipt(mid: string, uid: string) { const r = this.receipts.find(x => x.messageId === mid && x.userId === uid); return r ? { ...r } : null; }
  async addEvent(e: Omit<SyncEventRow, 'seq'>) { const row = { ...e, seq: ++this.evSeq }; this.events.push(row); return row; }
  async eventsAfter(cid: string, uid: string, after: number, lim: number) { return this.events.filter(e => e.coupleId === cid && e.seq > after && (e.userId === null || e.userId === uid)).slice(0, lim); }
  async prefs(uid: string) { return this.pf.get(uid) ?? { readReceipts: true, previews: false, messages: true, reminders: true, news: false }; }
  async setPrefs(uid: string, p: Partial<Prefs>) { this.pf.set(uid, { ...(await this.prefs(uid)), ...p }); }
  async leaveCouple(uid: string, at: Date) { const m = this.repo.members.find(x => x.userId === uid && !x.leftAt); if (!m) return null; m.leftAt = at; return m.coupleId; }
  async deleteUser(uid: string, at: Date) {
    for (const s of this.repo.sessions) if (s.userId === uid && !s.revokedAt) s.revokedAt = at;
    for (const [k, c] of this.repo.channels) if (c.userId === uid) this.repo.channels.delete(k);
    this.repo.users.delete(uid); this.repo.pw.delete(uid);
  }
}

import type { AdminRepo, AuditRow, ReportRow } from './ports.ts';
import type { PlatformRole } from '../../../../packages/shared/src/admin-policy.ts';

export class MemoryAdmin implements AdminRepo {
  roles: { userId: string; role: PlatformRole }[] = []; log: AuditRow[] = []; reps: ReportRow[] = []; bans = new Set<string>();
  constructor(private repo: MemoryRepo, private isVerified: (id: string) => Promise<boolean>) {}
  async rolesOf(u: string) { return this.roles.filter(r => r.userId === u).map(r => r.role); }
  async grantRole(u: string, role: PlatformRole) { if (!this.roles.some(r => r.userId === u && r.role === role)) this.roles.push({ userId: u, role }); }
  async revokeRole(u: string, role: PlatformRole) { this.roles = this.roles.filter(r => !(r.userId === u && r.role === role)); }
  async countRole(role: PlatformRole) { return this.roles.filter(r => r.role === role).length; }
  async audit(e: AuditRow) { this.log.push({ ...e }); }
  async insertReport(r: ReportRow) { this.reps.push({ ...r }); }
  async getReport(id: string) { return this.reps.find(r => r.id === id) ?? null; }
  async updateReport(id: string, p: Partial<ReportRow>) { const r = this.reps.find(x => x.id === id); if (r) Object.assign(r, p); }
  async reportFor(rep: string, mid: string) { return this.reps.find(r => r.reporterId === rep && r.messageId === mid) ?? null; }
  async openReports() { return this.reps.filter(r => r.status === 'open'); }
  async upheldAgainst(u: string) { return this.reps.filter(r => r.reportedUserId === u && r.status === 'upheld').length; }
  async setCercleBan(u: string, b: boolean) { if (b) this.bans.add(u); else this.bans.delete(u); }
  async cercleBanned(u: string) { return this.bans.has(u); }
  async counts() {
    const users = [...this.repo.users.values()];
    let verified = 0; for (const u of users) if (await this.isVerified(u.id)) verified++;
    return { users: users.length, activeUsers: users.filter(u => u.status === 'active').length, couples: this.repo.couples.length, verified, openReports: (await this.openReports()).length };
  }
}
