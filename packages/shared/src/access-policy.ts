/**
 * Politique d'accès centrale de GUIGGOL.
 * Chaque cas d'usage de l'API l'appelle avant toute lecture, modification, partage ou suppression.
 * L'interface ne sert jamais de seule barrière ; la base de données applique aussi ses propres invariants.
 */

export type Action = 'read' | 'download' | 'update' | 'share' | 'revoke' | 'delete';

export interface Actor {
  userId: string;
  sessionRevoked: boolean;
  /** Couple actif de l'acteur, ou null s'il n'en a pas. */
  activeCoupleId: string | null;
}

export interface Resource {
  ownerUserId: string;
  deleted: boolean;
  /** Couples vers lesquels un partage est actuellement actif (non révoqué). */
  activeShareCoupleIds: readonly string[];
}

export type Decision =
  | { allowed: true; reason: 'owner' | 'shared_with_partner' }
  | { allowed: false; reason: 'no_actor' | 'session_revoked' | 'resource_deleted' | 'owner_has_no_couple' | 'not_shared' | 'not_owner' };

const PARTNER_ACTIONS: ReadonlySet<Action> = new Set<Action>(['read', 'download']);

export function can(actor: Actor | null, action: Action, resource: Resource): Decision {
  if (actor === null) return { allowed: false, reason: 'no_actor' };
  if (actor.sessionRevoked) return { allowed: false, reason: 'session_revoked' };
  if (resource.deleted) return { allowed: false, reason: 'resource_deleted' };

  if (actor.userId === resource.ownerUserId) {
    if (action === 'share' && actor.activeCoupleId === null) {
      return { allowed: false, reason: 'owner_has_no_couple' };
    }
    return { allowed: true, reason: 'owner' };
  }

  if (!PARTNER_ACTIONS.has(action)) return { allowed: false, reason: 'not_owner' };

  const sharedWithActorsCouple =
    actor.activeCoupleId !== null && resource.activeShareCoupleIds.includes(actor.activeCoupleId);
  return sharedWithActorsCouple
    ? { allowed: true, reason: 'shared_with_partner' }
    : { allowed: false, reason: 'not_shared' };
}
