/**
 * Droits d'administration de la plateforme (D-036). Distincts de la politique d'accès des couples :
 * aucun rôle, même super administrateur, ne lit les messages, les médias ou les souvenirs privés.
 * La double authentification est obligatoire pour tout rôle d'administration.
 */
export type PlatformRole = 'super_admin' | 'moderator' | 'support';

export type AdminAction =
  | 'view_metrics'            // chiffres agrégés, sans contenu
  | 'view_account_status'     // statut, dates, certification oui/non, signalements
  | 'suspend_account'
  | 'restore_account'
  | 'handle_report'           // signalements du Cercle et des messages signalés (extrait transmis par le signalement)
  | 'review_certification'    // dossiers « vérification par l'équipe » (pièce visible le temps de l'examen, puis supprimée)
  | 'reply_support'
  | 'manage_roles'
  | 'manage_settings'         // prix, plafonds, textes
  | 'read_private_content';   // messages, médias, souvenirs : JAMAIS

const MATRIX: Record<PlatformRole, ReadonlySet<AdminAction>> = {
  super_admin: new Set(['view_metrics', 'view_account_status', 'suspend_account', 'restore_account', 'handle_report', 'review_certification', 'reply_support', 'manage_roles', 'manage_settings']),
  moderator: new Set(['view_account_status', 'suspend_account', 'handle_report', 'review_certification']),
  support: new Set(['view_account_status', 'reply_support']),
};

export interface AdminActor { roles: readonly PlatformRole[]; twoFactorVerified: boolean; sessionRevoked: boolean }

export type AdminDecision = { allowed: true } | { allowed: false; reason: 'no_role' | 'two_factor_required' | 'session_revoked' | 'private_content_forbidden' | 'not_permitted' };

export function adminCan(actor: AdminActor | null, action: AdminAction): AdminDecision {
  if (action === 'read_private_content') return { allowed: false, reason: 'private_content_forbidden' };
  if (!actor || actor.roles.length === 0) return { allowed: false, reason: 'no_role' };
  if (actor.sessionRevoked) return { allowed: false, reason: 'session_revoked' };
  if (!actor.twoFactorVerified) return { allowed: false, reason: 'two_factor_required' };
  return actor.roles.some(r => MATRIX[r].has(action)) ? { allowed: true } : { allowed: false, reason: 'not_permitted' };
}
