// Paiements du forfait Pro (D-089). Prix unique 4,99 USD par mois et par couple, aucun montant en francs
// guinéens montré au client. Moyens :
//  - appli Android : Google Play Billing (obligatoire pour un abonnement numérique vendu dans l'appli) ;
//  - site web : carte bancaire par Paddle (mode test tant que PADDLE_ENV=sandbox) ;
//  - site web : Orange Money manuel (le client envoie, déclare montant et numéro de transaction, l'équipe valide
//    avec une tolérance de 2 % sur le taux du jour).
// Rappel 3 jours avant la fin de l'essai, et de la période payée quand elle ne se renouvelle pas toute seule.
import crypto from 'node:crypto';
import { AppError, type Repo, type Clock, type Locale } from './ports.ts';
import type { Notify } from './push.service.ts';
import { coupleTrial, TRIAL_DAYS } from '../../../../packages/shared/src/identity.ts';
import {
  PRICE_USD_MONTH, REMINDER_DAYS, MAX_MONTHS, extendPeriod, orangeMoneyCheck, periodReminderDue, planOf,
  type PaySource, type Subscription,
} from '../../../../packages/shared/src/subscription.ts';
import { verifyPaddleSignature, parsePaddleEvent } from '../core/paddle.ts';
import { playAccountId, type PlayVerifier } from '../infra/google-play.ts';

export interface LiveSub {
  id: string; coupleId: string; payerId: string; store: PaySource; storeRef: string; storeToken: string | null;
  periodEndsAt: Date | null; canceledAt: Date | null; paymentFailedAt: Date | null; autoRenew: boolean;
}
export type SubPatch = Pick<LiveSub, 'store' | 'storeRef' | 'periodEndsAt' | 'canceledAt' | 'paymentFailedAt' | 'autoRenew'> & { storeToken?: string | null };
export interface ManualPayment {
  id: string; coupleId: string; userId: string; userName: string; amountDeclared: number; months: number; transactionRef: string; senderPhone: string;
  status: 'pending' | 'approved' | 'rejected'; ratePerUsd: number | null; amountExpected: number | null; rejectReason: string | null; createdAt: Date; decidedAt: Date | null;
}
export interface BillingRepo {
  liveSub(coupleId: string): Promise<LiveSub | null>;
  subByRef(storeRef: string): Promise<LiveSub | null>;
  /** Met à jour l'abonnement en cours du couple, ou le crée (verrou sur la ligne : pas de doublon). */
  upsertLive(coupleId: string, payerId: string, patch: SubPatch): Promise<void>;
  eventSeen(provider: 'paddle', id: string): Promise<boolean>;
  markEvent(provider: 'paddle', id: string, type: string): Promise<void>;
  insertManual(p: { coupleId: string; userId: string; amountDeclared: number; months: number; transactionRef: string; senderPhone: string }): Promise<string>;
  manualOf(coupleId: string): Promise<ManualPayment[]>;
  listManual(status: ManualPayment['status'], limit: number): Promise<ManualPayment[]>;
  getManual(id: string): Promise<ManualPayment | null>;
  /** Valide la déclaration et prolonge l'abonnement, dans une seule transaction. Faux si elle n'était plus en attente. */
  approveManual(id: string, adminId: string, rate: number, expected: number, newEnd: (currentEnd: Date | null) => Date): Promise<boolean>;
  rejectManual(id: string, adminId: string, reason: string): Promise<boolean>;
  trialEnding(now: Date, days: number, trialDays: number): Promise<{ userId: string; endsAt: Date }[]>;
  periodEnding(now: Date, days: number): Promise<LiveSub[]>;
  /** Vrai la première fois seulement (un rappel par personne, par type et par date de fin). */
  remind(userId: string, kind: 'trial_end' | 'period_end', endsAt: Date): Promise<boolean>;
  playToRefresh(now: Date): Promise<LiveSub[]>;
  isPlatformStaff(userId: string): Promise<boolean>;
}

export interface BillingConfig {
  orangeMoneyNumber: string | null;
  paddle: { env: 'sandbox' | 'production'; clientToken: string; priceId: string; webhookSecret: string } | null;
  play: { packageName: string; productId: string; basePlanId: string; verifier: PlayVerifier | null } | null;
  accountSecret: string;
  adminEmails: string[];
}
export type Mailer = (to: string, subject: string, text: string) => Promise<void>;

type Code = 'trial_end' | 'period_end' | 'om_approved' | 'om_rejected' | 'pro_active';
const MSG: Record<Locale, Record<Code, (date: string) => { subject: string; text: string }>> = {
  fr: {
    trial_end: d => ({ subject: 'Votre essai GUIGGOL se termine bientôt', text: `Votre essai gratuit de GUIGGOL se termine le ${d}. Pour garder le forfait Pro à deux (4,99 $ par mois pour le couple), ouvrez Profil › Notre abonnement.` }),
    period_end: d => ({ subject: 'Votre forfait GUIGGOL Pro arrive à échéance', text: `Votre forfait Pro se termine le ${d} et ne se renouvelle pas tout seul. Pour le prolonger, ouvrez Profil › Notre abonnement.` }),
    om_approved: d => ({ subject: 'Paiement Orange Money validé', text: `Merci ! Votre paiement Orange Money est validé : forfait Pro actif jusqu'au ${d}.` }),
    om_rejected: () => ({ subject: 'Paiement Orange Money non validé', text: "Nous n'avons pas pu valider votre paiement Orange Money. Ouvrez Profil › Notre abonnement pour voir le motif, ou écrivez à support@guiggol.com." }),
    pro_active: d => ({ subject: 'GUIGGOL Pro est actif', text: `Merci ! Le forfait Pro est actif pour vous deux jusqu'au ${d}.` }),
  },
  en: {
    trial_end: d => ({ subject: 'Your GUIGGOL trial ends soon', text: `Your free GUIGGOL trial ends on ${d}. To keep the Pro plan together ($4.99 a month for the couple), open Profile › Our subscription.` }),
    period_end: d => ({ subject: 'Your GUIGGOL Pro plan is ending', text: `Your Pro plan ends on ${d} and does not renew by itself. To extend it, open Profile › Our subscription.` }),
    om_approved: d => ({ subject: 'Orange Money payment approved', text: `Thank you! Your Orange Money payment is approved: Pro plan active until ${d}.` }),
    om_rejected: () => ({ subject: 'Orange Money payment not approved', text: 'We could not approve your Orange Money payment. Open Profile › Our subscription to see why, or write to support@guiggol.com.' }),
    pro_active: d => ({ subject: 'GUIGGOL Pro is active', text: `Thank you! The Pro plan is active for both of you until ${d}.` }),
  },
  zh: {
    trial_end: d => ({ subject: '您的 GUIGGOL 试用即将结束', text: `您的 GUIGGOL 免费试用将于 ${d} 结束。如需继续使用情侣专业版（每对情侣每月 4.99 美元），请打开“我的 › 我们的订阅”。` }),
    period_end: d => ({ subject: '您的 GUIGGOL 专业版即将到期', text: `您的专业版将于 ${d} 到期，且不会自动续订。如需续期，请打开“我的 › 我们的订阅”。` }),
    om_approved: d => ({ subject: 'Orange Money 付款已确认', text: `谢谢！您的 Orange Money 付款已确认：专业版有效期至 ${d}。` }),
    om_rejected: () => ({ subject: 'Orange Money 付款未通过', text: '我们无法确认您的 Orange Money 付款。请打开“我的 › 我们的订阅”查看原因，或发送邮件至 support@guiggol.com。' }),
    pro_active: d => ({ subject: 'GUIGGOL 专业版已开通', text: `谢谢！你们两人的专业版已开通，有效期至 ${d}。` }),
  },
};
const LANG: Record<Locale, string> = { fr: 'fr-FR', en: 'en-US', zh: 'zh-CN' };
export function billingMessage(locale: Locale, code: string, iso?: string) {
  const l = (MSG[locale] ? locale : 'fr') as Locale;
  const fn = MSG[l][code as Code]; if (!fn) return null;
  const date = iso ? new Date(iso).toLocaleDateString(LANG[l], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  return fn(date);
}

const TX_REF = /^[A-Za-z0-9.\-]{4,40}$/;
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export class BillingService {
  constructor(private d: { repo: Repo; billing: BillingRepo; clock: Clock; cfg: BillingConfig; notify?: Notify; mail?: Mailer }) {}

  private async couple(userId: string) {
    const m = await this.d.repo.activeMembership(userId);
    if (!m) throw new AppError('no_couple', 409);
    const members = (await this.d.repo.activeMembers(m.coupleId)).map(x => x.userId);
    return { coupleId: m.coupleId, members };
  }

  async isAdmin(userId: string): Promise<boolean> {
    if (await this.d.billing.isPlatformStaff(userId)) return true;
    if (!this.d.cfg.adminEmails.length) return false;
    const ch = await this.d.repo.channelsOf(userId);
    return ch.some(c => c.kind === 'email' && c.verifiedAt && this.d.cfg.adminEmails.includes(c.value.toLowerCase()));
  }
  private async guardAdmin(userId: string) { if (!(await this.isAdmin(userId))) throw new AppError('forbidden', 403); }

  /** Écran « Notre abonnement » : état, moyens de paiement disponibles, déclaration en attente. */
  async status(userId: string) {
    const now = this.d.clock.now();
    const me = await this.d.repo.getUser(userId);
    if (!me) throw new AppError('unauthenticated', 401);
    const m = await this.d.repo.activeMembership(userId);
    const members = m ? await this.d.repo.activeMembers(m.coupleId) : [];
    const partnerId = members.find(x => x.userId !== userId)?.userId;
    const partner = partnerId ? await this.d.repo.getUser(partnerId) : null;
    const trial = coupleTrial([me.createdAt, ...(partner ? [partner.createdAt] : [])], now);
    const live = m ? await this.d.billing.liveSub(m.coupleId) : null;
    const sub: (Subscription & { source: PaySource; autoRenew: boolean }) | null = live ? { payerId: live.payerId, trialEndsAt: null, periodEndsAt: live.periodEndsAt, canceledAt: live.canceledAt, paymentFailedAt: live.paymentFailedAt, source: live.store, autoRenew: live.autoRenew } : null;
    const p = planOf(new Date(trial.endsAt), sub, now);
    const manual = m ? await this.d.billing.manualOf(m.coupleId) : [];
    const pending = manual.find(x => x.status === 'pending') ?? null;
    const rejected = manual.find(x => x.status === 'rejected' && x.decidedAt && now.getTime() - x.decidedAt.getTime() < 14 * 86400_000 && (!pending || x.createdAt > pending.createdAt));
    const c = this.d.cfg;
    return {
      priceUsd: PRICE_USD_MONTH, currency: 'USD', maxMonths: MAX_MONTHS,
      plan: p.plan, state: p.state, source: p.source, endsAt: p.endsAt?.toISOString() ?? null, autoRenew: p.autoRenew,
      trialEndsAt: trial.endsAt, inCouple: !!m, payerIsMe: live ? live.payerId === userId : false,
      pending: pending ? { id: pending.id, createdAt: pending.createdAt.toISOString(), transactionRef: pending.transactionRef, months: pending.months } : null,
      rejected: rejected ? { reason: rejected.rejectReason, decidedAt: rejected.decidedAt!.toISOString(), transactionRef: rejected.transactionRef } : null,
      methods: {
        orangeMoney: c.orangeMoneyNumber ? { number: c.orangeMoneyNumber } : null,
        card: c.paddle ? { env: c.paddle.env, clientToken: c.paddle.clientToken, priceId: c.paddle.priceId } : null,
        googlePlay: c.play?.verifier ? { productId: c.play.productId, basePlanId: c.play.basePlanId, accountId: playAccountId(userId, c.accountSecret) } : null,
      },
      admin: await this.isAdmin(userId),
    };
  }

  // ---------------- Orange Money (site web) ----------------

  async declareOrangeMoney(userId: string, b: { amount: number; transactionRef: string; senderPhone: string; months: number }) {
    if (!this.d.cfg.orangeMoneyNumber) throw new AppError('method_unavailable', 503);
    const { coupleId } = await this.couple(userId);
    const ref = b.transactionRef.trim().replace(/\s+/g, '');
    if (!TX_REF.test(ref)) throw new AppError('invalid_transactionRef');
    if (!Number.isInteger(b.amount) || b.amount < 1 || b.amount > 100_000_000) throw new AppError('invalid_amount');
    if (!Number.isInteger(b.months) || b.months < 1 || b.months > MAX_MONTHS) throw new AppError('invalid_months');
    const id = await this.d.billing.insertManual({ coupleId, userId, amountDeclared: b.amount, months: b.months, transactionRef: ref, senderPhone: b.senderPhone });
    await this.d.repo.audit({ actorId: userId, action: 'billing.om_declared', resourceId: id }).catch(() => undefined);
    return { id, status: 'pending' };
  }

  async listPayments(adminId: string, status: ManualPayment['status']) {
    await this.guardAdmin(adminId);
    return (await this.d.billing.listManual(status, 200)).map(p => ({
      id: p.id, createdAt: p.createdAt.toISOString(), userName: p.userName, amountDeclared: p.amountDeclared, months: p.months,
      transactionRef: p.transactionRef, senderPhone: p.senderPhone, status: p.status, ratePerUsd: p.ratePerUsd, amountExpected: p.amountExpected,
      rejectReason: p.rejectReason, decidedAt: p.decidedAt?.toISOString() ?? null,
    }));
  }

  async decidePayment(adminId: string, id: string, b: { approve: boolean; rate?: number | undefined; reason?: string | undefined }) {
    await this.guardAdmin(adminId);
    const p = await this.d.billing.getManual(id);
    if (!p) throw new AppError('not_found', 404);
    if (p.status !== 'pending') throw new AppError('already_decided', 409);
    if (p.userId === adminId) throw new AppError('cannot_approve_own_payment', 403);
    const now = this.d.clock.now();
    const out: { endsAt: Date | null } = { endsAt: null };
    if (b.approve) {
      if (typeof b.rate !== 'number') throw new AppError('invalid_rate');
      let chk; try { chk = orangeMoneyCheck(p.amountDeclared, p.months, b.rate); } catch { throw new AppError('invalid_rate'); }
      if (!chk.ok) throw new AppError('amount_too_low', 409);
      const ok = await this.d.billing.approveManual(id, adminId, b.rate, chk.expected, cur => (out.endsAt = extendPeriod(cur, now, p.months)));
      if (!ok) throw new AppError('already_decided', 409);
    } else {
      const reason = (b.reason ?? '').trim().slice(0, 300);
      if (!reason) throw new AppError('invalid_reason');
      if (!(await this.d.billing.rejectManual(id, adminId, reason))) throw new AppError('already_decided', 409);
    }
    await this.d.repo.audit({ actorId: adminId, action: b.approve ? 'billing.om_approved' : 'billing.om_rejected', resourceId: id }).catch(() => undefined);
    const members = (await this.d.repo.activeMembers(p.coupleId)).map(x => x.userId);
    const code: Code = b.approve ? 'om_approved' : 'om_rejected';
    for (const uid of b.approve ? members : [p.userId]) await this.tell(uid, code, out.endsAt ?? undefined);
    return { ok: true, endsAt: out.endsAt?.toISOString() ?? null };
  }

  // ---------------- Carte bancaire (Paddle, site web) ----------------

  /** Données à joindre au paiement : Paddle les renvoie telles quelles dans ses notifications. */
  async cardCheckout(userId: string) {
    const p = this.d.cfg.paddle;
    if (!p) throw new AppError('method_unavailable', 503);
    const { coupleId } = await this.couple(userId);
    const email = (await this.d.repo.channelsOf(userId)).find(c => c.kind === 'email' && c.verifiedAt)?.value ?? null;
    return { env: p.env, clientToken: p.clientToken, priceId: p.priceId, customData: { userId, coupleId }, email };
  }

  /** Notification signée de Paddle. Rejouée ou mal signée : refusée ; évènement déjà traité : ignoré. */
  async paddleWebhook(raw: string, signature: string | undefined) {
    const p = this.d.cfg.paddle;
    if (!p) throw new AppError('not_found', 404);
    const now = this.d.clock.now();
    if (!verifyPaddleSignature(signature, raw, p.webhookSecret, now)) throw new AppError('bad_signature', 401);
    let body: unknown; try { body = JSON.parse(raw); } catch { throw new AppError('invalid_json'); }
    const ev = parsePaddleEvent(body);
    if (!ev) return { ok: true, ignored: true };
    if (await this.d.billing.eventSeen('paddle', ev.eventId)) return { ok: true, duplicate: true };
    if (ev.priceIds.length && !ev.priceIds.includes(p.priceId)) { await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType); return { ok: true, ignored: true }; }

    const ref = `paddle:${ev.subscriptionId}`;
    const known = await this.d.billing.subByRef(ref);
    let coupleId = known?.coupleId ?? ev.coupleId, payerId = known?.payerId ?? ev.userId;
    if (!coupleId || !payerId) { console.warn('[paddle] abonnement sans couple', ev.subscriptionId); await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType); return { ok: true, ignored: true }; }
    const members = (await this.d.repo.activeMembers(coupleId)).map(x => x.userId);
    if (!members.includes(payerId)) { console.warn('[paddle] payeur absent du couple', ev.subscriptionId); await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType); return { ok: true, ignored: true }; }

    const live = await this.d.billing.liveSub(coupleId);
    const same = live?.storeRef === ref ? live : null;
    let patch: SubPatch;
    if (ev.status === 'active' || ev.status === 'trialing') {
      patch = { store: 'paddle', storeRef: ref, periodEndsAt: ev.periodEndsAt ?? same?.periodEndsAt ?? null, canceledAt: ev.cancelScheduled ? (same?.canceledAt ?? now) : null, paymentFailedAt: null, autoRenew: !ev.cancelScheduled };
    } else if (ev.status === 'past_due') {
      patch = { store: 'paddle', storeRef: ref, periodEndsAt: ev.periodEndsAt ?? same?.periodEndsAt ?? null, canceledAt: same?.canceledAt ?? null, paymentFailedAt: same?.paymentFailedAt ?? now, autoRenew: true };
    } else if (ev.status === 'canceled' || ev.status === 'paused') {
      if (!same) { await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType); return { ok: true, ignored: true }; } // ne remplace jamais un autre abonnement en cours
      patch = { store: 'paddle', storeRef: ref, periodEndsAt: ev.status === 'canceled' ? (ev.canceledAt ?? now) : (same.periodEndsAt ?? now), canceledAt: ev.canceledAt ?? now, paymentFailedAt: null, autoRenew: false };
    } else { await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType); return { ok: true, ignored: true }; }

    await this.d.billing.upsertLive(coupleId, payerId, patch);
    await this.d.billing.markEvent('paddle', ev.eventId, ev.eventType);
    if ((ev.eventType === 'subscription.created' || ev.eventType === 'subscription.activated') && patch.periodEndsAt) {
      for (const uid of members) await this.tell(uid, 'pro_active', patch.periodEndsAt);
    }
    return { ok: true };
  }

  // ---------------- Google Play (appli Android) ----------------

  async verifyPlay(userId: string, b: { purchaseToken: string; productId: string }) {
    const play = this.d.cfg.play;
    if (!play?.verifier) throw new AppError('method_unavailable', 503);
    if (b.productId !== play.productId) throw new AppError('invalid_productId');
    const { coupleId, members } = await this.couple(userId);
    const s = await play.verifier.get(b.purchaseToken);
    if (!s || s.productId !== play.productId) throw new AppError('invalid_purchase', 400);
    if (s.accountId && s.accountId !== playAccountId(userId, this.d.cfg.accountSecret)) throw new AppError('purchase_other_account', 403);
    const now = this.d.clock.now();
    const valid = (s.state === 'active' || s.state === 'grace' || s.state === 'canceled') && !!s.expiresAt && s.expiresAt > now;
    if (!valid) throw new AppError('purchase_inactive', 409);
    if (!s.acknowledged) await play.verifier.acknowledge(play.productId, b.purchaseToken);
    const ref = `gp:${sha(b.purchaseToken)}`;
    const other = await this.d.billing.subByRef(ref);
    if (other && other.coupleId !== coupleId) throw new AppError('purchase_used', 409);
    const live = await this.d.billing.liveSub(coupleId);
    await this.d.billing.upsertLive(coupleId, userId, {
      store: 'google_play', storeRef: ref, storeToken: b.purchaseToken, periodEndsAt: s.expiresAt,
      canceledAt: s.autoRenew ? null : (live?.storeRef === ref ? live.canceledAt : null) ?? now,
      paymentFailedAt: s.state === 'grace' ? now : null, autoRenew: s.autoRenew,
    });
    if (live?.storeRef !== ref) for (const uid of members) await this.tell(uid, 'pro_active', s.expiresAt!);
    return { ok: true, endsAt: s.expiresAt!.toISOString() };
  }

  /** Renouvellements Google Play : revérifie les abonnements qui arrivent à échéance (toutes les 6 heures). */
  async refreshPlay() {
    const play = this.d.cfg.play;
    if (!play?.verifier) return 0;
    let n = 0;
    for (const sub of await this.d.billing.playToRefresh(this.d.clock.now())) {
      if (!sub.storeToken) continue;
      try {
        const s = await play.verifier.get(sub.storeToken);
        if (!s) continue;
        const now = this.d.clock.now();
        await this.d.billing.upsertLive(sub.coupleId, sub.payerId, {
          store: 'google_play', storeRef: sub.storeRef, storeToken: sub.storeToken, periodEndsAt: s.expiresAt ?? sub.periodEndsAt,
          canceledAt: s.autoRenew ? null : sub.canceledAt ?? now, paymentFailedAt: s.state === 'grace' || s.state === 'on_hold' ? sub.paymentFailedAt ?? now : null, autoRenew: s.autoRenew,
        });
        n++;
      } catch (e) { console.warn('[google-play] revérification', e instanceof Error ? e.message : e); }
    }
    return n;
  }

  // ---------------- Rappels ----------------

  /** Toutes les heures : rappel 3 jours avant la fin (notification + e-mail), une seule fois. */
  async sendReminders() {
    const now = this.d.clock.now(); let n = 0;
    for (const r of await this.d.billing.trialEnding(now, REMINDER_DAYS, TRIAL_DAYS)) {
      if (await this.d.billing.remind(r.userId, 'trial_end', r.endsAt)) { await this.tell(r.userId, 'trial_end', r.endsAt); n++; }
    }
    for (const s of await this.d.billing.periodEnding(now, REMINDER_DAYS)) {
      if (!periodReminderDue(s, now)) continue;
      for (const m of await this.d.repo.activeMembers(s.coupleId)) {
        if (await this.d.billing.remind(m.userId, 'period_end', s.periodEndsAt!)) { await this.tell(m.userId, 'period_end', s.periodEndsAt!); n++; }
      }
    }
    return n;
  }

  /** Notification sur le téléphone + e-mail (si l'adresse est vérifiée). Ne fait jamais échouer l'action. */
  private async tell(userId: string, code: Code, endsAt?: Date) {
    const iso = endsAt?.toISOString();
    try { await this.d.notify?.(userId, 'billing', null, JSON.stringify({ code, endsAt: iso }), '/abonnement'); } catch { /* sans notification */ }
    if (!this.d.mail) return;
    try {
      const u = await this.d.repo.getUser(userId);
      const email = (await this.d.repo.channelsOf(userId)).find(c => c.kind === 'email' && c.verifiedAt)?.value;
      const msg = u && billingMessage(u.locale, code, iso);
      if (email && msg) await this.d.mail(email, msg.subject, msg.text);
    } catch (e) { console.warn('[billing] e-mail', e instanceof Error ? e.message : e); }
  }
}
