// Abonnement Premium (D-035) : un seul abonnement par couple, 4,99 USD par mois, essai de 14 jours.
// L'essai n'est accordé qu'une fois par personne : former un nouveau couple ne redonne pas d'essai.
// Les paiements passent par Google Play et l'App Store ; le serveur ne fait que lire leur état vérifié.

export const PRICE_USD_MONTH = 4.99;
export const TRIAL_DAYS = 14;
export const TRIAL_REMINDER_DAYS = 2;   // rappel avant la fin de l'essai
export const GRACE_DAYS = 7;            // paiement refusé : accès gardé pendant que le store réessaie
const DAY = 86_400_000;

export type SubState = 'none' | 'trialing' | 'active' | 'grace' | 'canceled' | 'expired';

export interface Subscription {
  payerId: string;
  trialEndsAt: Date | null;
  periodEndsAt: Date | null;       // fin de la période payée en cours
  canceledAt: Date | null;         // résiliation : l'accès reste jusqu'à la fin de la période
  paymentFailedAt: Date | null;    // dernier échec de prélèvement non résolu
}

export function stateOf(s: Subscription | null, now: Date): SubState {
  if (!s) return 'none';
  const t = now.getTime();
  if (s.trialEndsAt && t < s.trialEndsAt.getTime() && !s.periodEndsAt) return s.canceledAt ? 'canceled' : 'trialing';
  if (s.periodEndsAt && t < s.periodEndsAt.getTime()) return s.canceledAt ? 'canceled' : 'active';
  if (s.paymentFailedAt && !s.canceledAt && s.periodEndsAt && t < s.periodEndsAt.getTime() + GRACE_DAYS * DAY) return 'grace';
  return 'expired';
}

export const hasPremium = (st: SubState) => st === 'trialing' || st === 'active' || st === 'grace' || st === 'canceled';

/** Essai possible seulement si aucun des deux partenaires n'en a déjà eu un (par compte ou par personne certifiée). */
export function trialAllowed(partners: { userId: string; personKey: string | null }[], used: { userIds: ReadonlySet<string>; personKeys: ReadonlySet<string> }): boolean {
  return partners.every(p => !used.userIds.has(p.userId) && !(p.personKey && used.personKeys.has(p.personKey)));
}

export function trialEnd(start: Date): Date { return new Date(start.getTime() + TRIAL_DAYS * DAY); }

/** Le rappel part une seule fois, 2 jours avant la fin de l'essai. */
export function trialReminderDue(s: Subscription, now: Date, alreadySent: boolean): boolean {
  if (alreadySent || !s.trialEndsAt || s.canceledAt || s.periodEndsAt) return false;
  const left = s.trialEndsAt.getTime() - now.getTime();
  return left > 0 && left <= TRIAL_REMINDER_DAYS * DAY;
}

/** L'abonnement suit celui qui paie : s'il quitte le couple, l'autre perd Premium, lui le garde pour son compte. */
export function premiumFor(userId: string, coupleMemberIds: readonly string[], subs: readonly Subscription[], now: Date): boolean {
  return subs.some(s => coupleMemberIds.includes(s.payerId) && coupleMemberIds.includes(userId) && hasPremium(stateOf(s, now)));
}
