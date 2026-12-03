// Abonnement Pro (D-035, D-053, D-089) : un seul abonnement par couple, prix unique 4,99 USD par mois
// pour le monde entier (aucun prix en francs guinéens affiché), essai de 10 jours partagé par le couple.
// Moyens de paiement : Google Play (appli Android), carte bancaire par Paddle (site web), Orange Money
// déclaré par le client et validé par l'équipe (site web). Le serveur seul décide de l'état de l'abonnement.
// Aucun import : ce fichier est aussi lu par l'interface web (contrôle du montant Orange Money côté équipe).
export const TRIAL_DAYS = 10;            // essai gratuit du couple (D-053, D-068)
export const PRICE_USD_MONTH = 4.99;
export const PRICE_USD_CENTS = 499;
export const REMINDER_DAYS = 3;          // rappel 3 jours avant la fin de l'essai ou de la période payée
export const TRIAL_REMINDER_DAYS = REMINDER_DAYS;
export const GRACE_DAYS = 7;             // paiement refusé : accès gardé pendant que le prestataire réessaie
export const ORANGE_MONEY_TOLERANCE = 0.02; // montant déclaré accepté jusqu'à 2 % sous le montant attendu au taux du jour
export const MAX_MONTHS = 12;
const DAY = 86_400_000;

export type SubState = 'none' | 'trialing' | 'active' | 'grace' | 'canceled' | 'expired';
export type PaySource = 'google_play' | 'app_store' | 'paddle' | 'orange_money';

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

/** Le rappel part une seule fois, 3 jours avant la fin de l'essai. */
export function trialReminderDue(s: Subscription, now: Date, alreadySent: boolean): boolean {
  if (alreadySent || !s.trialEndsAt || s.canceledAt || s.periodEndsAt) return false;
  return reminderWindow(s.trialEndsAt, now);
}

/** Vrai pendant les 3 derniers jours avant `endsAt`. */
export function reminderWindow(endsAt: Date, now: Date, days = REMINDER_DAYS): boolean {
  const left = endsAt.getTime() - now.getTime();
  return left > 0 && left <= days * DAY;
}

/**
 * Rappel de fin de période payée : seulement si l'abonnement ne se renouvelle pas tout seul
 * (Orange Money, ou abonnement résilié). Un abonnement qui se renouvelle n'a pas besoin d'être relancé.
 */
export function periodReminderDue(s: { periodEndsAt: Date | null; canceledAt: Date | null; autoRenew: boolean }, now: Date): boolean {
  if (!s.periodEndsAt) return false;
  if (s.autoRenew && !s.canceledAt) return false;
  return reminderWindow(s.periodEndsAt, now);
}

/** L'abonnement suit celui qui paie : s'il quitte le couple, l'autre perd Premium, lui le garde pour son compte. */
export function premiumFor(userId: string, coupleMemberIds: readonly string[], subs: readonly Subscription[], now: Date): boolean {
  return subs.some(s => coupleMemberIds.includes(s.payerId) && coupleMemberIds.includes(userId) && hasPremium(stateOf(s, now)));
}

/** Ajoute des mois calendaires (le 31 janvier + 1 mois = 28 ou 29 février). */
export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  const day = r.getUTCDate();
  r.setUTCDate(1); r.setUTCMonth(r.getUTCMonth() + months);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

/** Nouvelle fin de période : on prolonge à partir de la fin en cours si elle est encore à venir, sinon d'aujourd'hui. */
export function extendPeriod(currentEnd: Date | null, now: Date, months: number): Date {
  const from = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return addMonths(from, months);
}

/**
 * Orange Money : le client déclare le montant envoyé (en monnaie locale) ; l'équipe saisit le taux du jour
 * (unités locales pour 1 USD). Accepté si le montant déclaré atteint au moins 98 % du montant attendu.
 */
export function orangeMoneyCheck(declared: number, months: number, ratePerUsd: number) {
  if (!Number.isFinite(declared) || declared <= 0 || !Number.isInteger(months) || months < 1 || months > MAX_MONTHS || !Number.isFinite(ratePerUsd) || ratePerUsd <= 0) {
    throw new RangeError('invalid_amount');
  }
  const expected = Math.round(PRICE_USD_CENTS * months * ratePerUsd / 100);
  const minimum = Math.ceil(expected * (1 - ORANGE_MONEY_TOLERANCE));
  return { expected, minimum, ok: declared >= minimum, gapPercent: Math.round((declared - expected) / expected * 1000) / 10 };
}

export type Plan = 'trial' | 'pro' | 'expired';
/** Vue d'ensemble pour l'écran « Notre abonnement » : Pro payé, sinon essai, sinon terminé. */
export function planOf(trialEndsAt: Date, sub: (Subscription & { source: PaySource; autoRenew: boolean }) | null, now: Date) {
  const st = stateOf(sub, now);
  if (sub && hasPremium(st) && st !== 'trialing') {
    return { plan: 'pro' as Plan, state: st, source: sub.source, endsAt: sub.periodEndsAt, autoRenew: sub.autoRenew && !sub.canceledAt };
  }
  if (now.getTime() < trialEndsAt.getTime()) return { plan: 'trial' as Plan, state: 'trialing' as SubState, source: null, endsAt: trialEndsAt, autoRenew: false };
  return { plan: 'expired' as Plan, state: st === 'none' ? 'expired' as SubState : st, source: sub?.source ?? null, endsAt: sub?.periodEndsAt ?? trialEndsAt, autoRenew: false };
}
