// Espace couple (B-12) : création, invitation par lien ou QR, acceptation, deux membres au maximum.
import type { Repo, Clock, Ids } from './ports.ts';
import { AppError } from './ports.ts';
import { createInvitation, checkInvitation, invitationLink } from '../core/invitation.ts';
import { sha256 } from '../core/crypto.ts';
import { canWriteOrJoin } from '../../../../packages/shared/src/identity.ts';

export class CoupleService {
  constructor(private d: { repo: Repo; clock: Clock; ids: Ids; appOrigin: string; isVerified: (userId: string) => Promise<boolean> }) {}

  private async mayJoin(userId: string) {
    const u = await this.d.repo.getUser(userId);
    if (!u || u.status !== 'active') throw new AppError('unauthenticated', 401);
    if (!canWriteOrJoin(await this.d.isVerified(userId), u.createdAt, this.d.clock.now())) throw new AppError('certification_required', 403);
  }

  async createCouple(userId: string, since: string | null) {
    await this.mayJoin(userId);
    if (await this.d.repo.activeMembership(userId)) throw new AppError('already_in_couple', 409);
    const id = this.d.ids.next();
    await this.d.repo.insertCouple({ id, createdAt: this.d.clock.now(), since });
    await this.d.repo.addMember({ coupleId: id, userId, role: 'creator', leftAt: null });
    await this.d.repo.audit({ actorId: userId, action: 'couple.created', resourceId: id });
    return { coupleId: id };
  }

  async invite(userId: string) {
    const m = await this.d.repo.activeMembership(userId);
    if (!m) throw new AppError('no_couple', 409);
    if ((await this.d.repo.activeMembers(m.coupleId)).length >= 2) throw new AppError('couple_full', 409);
    const inv = createInvitation(this.d.clock.now());
    await this.d.repo.insertInvitation({ id: this.d.ids.next(), coupleId: m.coupleId, createdBy: userId, tokenHash: inv.tokenHash, expiresAt: inv.expiresAt, acceptedAt: null });
    await this.d.repo.audit({ actorId: userId, action: 'couple.invitation_created', resourceId: m.coupleId });
    return { link: invitationLink(this.d.appOrigin, inv.token), expiresAt: inv.expiresAt };
  }

  async accept(userId: string, token: string) {
    await this.mayJoin(userId);
    const inv = await this.d.repo.invitationByHash(sha256(token));
    const already = !!(await this.d.repo.activeMembership(userId));
    const state = checkInvitation(token, inv, userId, already, this.d.clock.now());
    if (state !== 'ok' || !inv) throw new AppError(`invitation_${state}`, 409);
    if ((await this.d.repo.activeMembers(inv.coupleId)).length >= 2) throw new AppError('couple_full', 409);
    await this.d.repo.addMember({ coupleId: inv.coupleId, userId, role: 'partner', leftAt: null });
    await this.d.repo.markInvitationAccepted(inv.id, this.d.clock.now(), userId);
    await this.d.repo.audit({ actorId: userId, action: 'couple.joined', resourceId: inv.coupleId });
    return { coupleId: inv.coupleId };
  }
}
