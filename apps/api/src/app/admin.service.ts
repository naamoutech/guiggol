// Console d'administration (Phase 6, D-036) : chaque action passe par adminCan et est inscrite au journal,
// qu'elle soit acceptée ou refusée. Aucune méthode ne renvoie de message, de média ou de souvenir.
import type { Repo, DataRepo, AdminRepo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { adminCan, type AdminAction, type PlatformRole } from '../../../../packages/shared/src/admin-policy.ts';
import { sanction } from '../../../../packages/shared/src/cercle.ts';

export interface AdminSession { userId: string; twoFactorVerified: boolean; sessionRevoked: boolean }

export class AdminService {
  constructor(private d: { repo: Repo; data: DataRepo; admin: AdminRepo; clock: Clock; isVerified: (id: string) => Promise<boolean> }) {}

  private async guard(s: AdminSession, action: AdminAction, targetId: string | null, meta: AuditMeta = {}) {
    const roles = await this.d.admin.rolesOf(s.userId);
    const dec = adminCan({ roles, twoFactorVerified: s.twoFactorVerified, sessionRevoked: s.sessionRevoked }, action);
    await this.d.admin.audit({ actorId: s.userId, action, targetId, allowed: dec.allowed, at: this.d.clock.now(), meta });
    if (!dec.allowed) throw new AppError(dec.reason, 403);
    return roles;
  }

  /** Chiffres agrégés uniquement. */
  async metrics(s: AdminSession) { await this.guard(s, 'view_metrics', null); return this.d.admin.counts(); }

  /** Fiche de compte : état, dates, certification oui/non, signalements ; jamais de contenu. */
  async accountStatus(s: AdminSession, userId: string) {
    await this.guard(s, 'view_account_status', userId);
    const u = await this.d.repo.getUser(userId);
    if (!u) throw new AppError('not_found', 404);
    const m = await this.d.repo.activeMembership(userId);
    return { id: u.id, displayName: u.displayName, country: u.country, status: u.status, createdAt: u.createdAt.toISOString(), verified: await this.d.isVerified(userId), inCouple: !!m, upheldReports: await this.d.admin.upheldAgainst(userId), cercleBanned: await this.d.admin.cercleBanned(userId) };
  }

  async suspend(s: AdminSession, userId: string, reason: string) {
    await this.guard(s, 'suspend_account', userId, { reason: reason.slice(0, 120) });
    if (userId === s.userId) throw new AppError('cannot_suspend_self', 409);
    if ((await this.d.admin.rolesOf(userId)).includes('super_admin')) throw new AppError('cannot_suspend_super_admin', 409);
    const now = this.d.clock.now();
    await this.d.repo.updateUser(userId, { status: 'suspended' });
    for (const ses of await this.d.repo.sessionsOf(userId)) if (!ses.revokedAt) await this.d.repo.revokeSession(ses.id, now);
  }

  async restore(s: AdminSession, userId: string) {
    await this.guard(s, 'restore_account', userId);
    const u = await this.d.repo.getUser(userId);
    if (!u || u.status !== 'suspended') throw new AppError('not_suspended', 409);
    await this.d.repo.updateUser(userId, { status: 'active' });
  }

  /** Signalements : le modérateur voit l'extrait que le signalant a transmis, rien d'autre de la conversation. */
  async reports(s: AdminSession) { await this.guard(s, 'handle_report', null); return this.d.admin.openReports(); }

  async decideReport(s: AdminSession, reportId: string, decision: 'upheld' | 'dismissed') {
    await this.guard(s, 'handle_report', reportId, { decision });
    const r = await this.d.admin.getReport(reportId);
    if (!r || r.status !== 'open') throw new AppError('not_found', 404);
    if (r.reportedUserId === s.userId) throw new AppError('conflict_of_interest', 409);
    await this.d.admin.updateReport(reportId, { status: decision, decidedBy: s.userId, decidedAt: this.d.clock.now() });
    const result = sanction(await this.d.admin.upheldAgainst(r.reportedUserId));
    if (result === 'banned') await this.d.admin.setCercleBan(r.reportedUserId, true);
    return { sanction: result };
  }

  /** Rôles : seul le super administrateur ; la personne doit avoir un compte actif et certifié. */
  async grantRole(s: AdminSession, userId: string, role: PlatformRole) {
    await this.guard(s, 'manage_roles', userId, { role, op: 'grant' });
    const u = await this.d.repo.getUser(userId);
    if (!u || u.status !== 'active') throw new AppError('not_found', 404);
    if (!(await this.d.isVerified(userId))) throw new AppError('certification_required', 409);
    await this.d.admin.grantRole(userId, role, s.userId, this.d.clock.now());
  }

  async revokeRole(s: AdminSession, userId: string, role: PlatformRole) {
    await this.guard(s, 'manage_roles', userId, { role, op: 'revoke' });
    if (role === 'super_admin' && (await this.d.admin.countRole('super_admin')) <= 1 && (await this.d.admin.rolesOf(userId)).includes('super_admin')) throw new AppError('last_super_admin', 409);
    await this.d.admin.revokeRole(userId, role);
  }

  /** Lire un message, un média ou un souvenir privé : toujours refusé, et la tentative est journalisée. */
  async readPrivateContent(s: AdminSession, resourceId: string): Promise<never> {
    await this.guard(s, 'read_private_content', resourceId);
    throw new AppError('private_content_forbidden', 403);
  }
}
type AuditMeta = Record<string, string | number | boolean>;
