// « Je pense à toi » (accueil) : un geste sans texte envoyé au partenaire. Un même identifiant d'appareil
// ne crée jamais deux gestes ; au plus un geste toutes les 5 secondes (les touches répétées sont regroupées).
import type { Notify } from './push.service.ts';
import type { Repo, Clock, Ids } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext, assertMayWrite } from './access.ts';

export interface PulseRow { id: string; senderId: string; at: Date; seenAt: Date | null }
export interface PulseRepo {
  insert(p: { id: string; coupleId: string; senderId: string; clientId: string; at: Date; mood?: string | null }): Promise<PulseRow>;
  lastFrom(coupleId: string, senderId: string): Promise<PulseRow | null>;
  unseenFrom(coupleId: string, senderId: string): Promise<{ count: number; last: Date | null; mood: string | null }>;
  markSeen(coupleId: string, senderId: string, at: Date): Promise<void>;
}
const MIN_GAP_MS = 5000;

export class PulseService {
  constructor(private d: { repo: Repo; pulses: PulseRepo; clock: Clock; ids: Ids; isVerified: (id: string) => Promise<boolean>; notify?: Notify }) {}

  private async ctx(userId: string) {
    const c = await actorContext(this.d.repo, userId);
    if (!c.coupleId) throw new AppError('no_couple', 409);
    const partner = (await this.d.repo.activeMembers(c.coupleId)).find(m => m.userId !== userId) ?? null;
    return { coupleId: c.coupleId, partnerId: partner?.userId ?? null };
  }

  async send(userId: string, clientId: string, mood?: string) {
    await assertMayWrite(this.d.repo, this.d.clock, this.d.isVerified, userId);
    const c = await this.ctx(userId);
    if (!c.partnerId) throw new AppError('no_partner', 409);
    const now = this.d.clock.now();
    const last = await this.d.pulses.lastFrom(c.coupleId, userId);
    if (last && now.getTime() - last.at.getTime() < MIN_GAP_MS && !mood) return { at: last.at.toISOString(), grouped: true };
    const p = await this.d.pulses.insert({ id: this.d.ids.next(), coupleId: c.coupleId, senderId: userId, clientId, at: now, mood: mood ?? null });
    void this.d.notify?.(c.partnerId, 'pulse', userId, mood);
    return { at: p.at.toISOString(), grouped: false };
  }

  /** Pour l'accueil : gestes reçus non vus, et état de mon dernier geste (vu ou non). */
  async status(userId: string) {
    const c = await this.ctx(userId);
    if (!c.partnerId) return { incoming: 0, incomingAt: null, mineAt: null, mineSeen: false };
    const inc = await this.d.pulses.unseenFrom(c.coupleId, c.partnerId);
    const mine = await this.d.pulses.lastFrom(c.coupleId, userId);
    return { incoming: inc.count, incomingAt: inc.last?.toISOString() ?? null, incomingMood: inc.mood, mineAt: mine?.at.toISOString() ?? null, mineSeen: !!mine?.seenAt };
  }

  async seen(userId: string) {
    const c = await this.ctx(userId);
    if (c.partnerId) await this.d.pulses.markSeen(c.coupleId, c.partnerId, this.d.clock.now());
    return { ok: true };
  }
}
