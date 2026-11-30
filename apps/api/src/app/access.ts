// Contexte d'accès commun : qui est l'acteur, dans quel couple, et a-t-il le droit d'écrire ?
import type { Repo, Clock } from './ports.ts';
import { AppError } from './ports.ts';
import { canWriteOrJoin } from '../../../../packages/shared/src/identity.ts';

export async function actorContext(repo: Repo, userId: string) {
  const user = await repo.getUser(userId);
  if (!user || user.status !== 'active') throw new AppError('unauthenticated', 401);
  const m = await repo.activeMembership(userId);
  return { user, coupleId: m?.coupleId ?? null };
}

/** Écrire (messages, souvenirs, partages) : certifié, ou encore dans le délai de 10 jours (D-033). */
export async function assertMayWrite(repo: Repo, clock: Clock, isVerified: (id: string) => Promise<boolean>, userId: string) {
  const { user } = await actorContext(repo, userId);
  if (!canWriteOrJoin(await isVerified(userId), user.createdAt, clock.now())) throw new AppError('certification_required', 403);
}
