'use client';
// Notre abonnement (D-053, D-089) : forfait Pro du couple, prix unique 4,99 $ par mois, essai de 10 jours.
// Appli Android : Google Play uniquement (règle du store pour un abonnement numérique). Site web : carte bancaire
// (Paddle) ou Orange Money déclaré puis validé par l'équipe. Aucun montant en francs guinéens n'est affiché.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';
import { useTrial, trialText, priceLabel } from '../../lib/trial';
import { isNativeApp, nativePlatform, playBillingAvailable, playSubscribe, playExistingToken, playManage } from '../../lib/native';

type Source = 'google_play' | 'app_store' | 'paddle' | 'orange_money';
interface Billing {
  priceUsd: number; maxMonths: number; plan: 'trial' | 'pro' | 'expired'; source: Source | null; endsAt: string | null; autoRenew: boolean;
  inCouple: boolean; pending: { transactionRef: string; months: number } | null; rejected: { reason: string | null; transactionRef: string } | null;
  methods: { orangeMoney: { number: string } | null; card: { env: 'sandbox' | 'production'; clientToken: string; priceId: string } | null; googlePlay: { productId: string; basePlanId: string; accountId: string } | null };
  admin: boolean;
}
interface PaddleJs {
  Environment: { set(e: string): void };
  Initialize(o: { token: string; eventCallback?: (e: { name?: string }) => void }): void;
  Checkout: { open(o: Record<string, unknown>): void };
}

const prettyPhone = (n: string) => n.replace(/^(\+224)(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5');

let paddleReady: Promise<PaddleJs> | null = null;
function loadPaddle(env: string, token: string, onEvent: (name: string) => void): Promise<PaddleJs> {
  const w = window as unknown as { Paddle?: PaddleJs; __guiggolPaddleEvent?: (n: string) => void };
  w.__guiggolPaddleEvent = onEvent;
  paddleReady ??= new Promise<PaddleJs>((ok, ko) => {
    const init = () => {
      const P = w.Paddle; if (!P) return ko(new ApiError('pay_failed', 0));
      if (env === 'sandbox') P.Environment.set('sandbox');
      P.Initialize({ token, eventCallback: e => { if (e?.name) w.__guiggolPaddleEvent?.(e.name); } });
      ok(P);
    };
    if (w.Paddle) return init();
    const s = document.createElement('script');
    s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js'; s.async = true;
    s.onload = init; s.onerror = () => { paddleReady = null; ko(new ApiError('pay_failed', 0)); };
    document.head.appendChild(s);
  });
  return paddleReady;
}

export default function Abonnement() {
  const { t, locale } = useI18n();
  const { me } = useMe();
  const trial = useTrial(me);
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const [b, setB] = useState<Billing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [play, setPlay] = useState(false);
  const [cardDone, setCardDone] = useState(false);
  const [omOpen, setOmOpen] = useState(false);
  const [om, setOm] = useState({ months: 1, amount: '', ref: '', phone: '+224 ' });
  const [copied, setCopied] = useState(false);
  const [app, setApp] = useState(false), [android, setAndroid] = useState(false);
  useEffect(() => { setApp(isNativeApp()); setAndroid(nativePlatform() === 'android'); }, []);
  const fail = (x: unknown) => setError(x instanceof ApiError ? x.code : 'pay_failed');
  const load = useCallback(() => api<Billing>('/billing').then(x => { setB(x); return x; }), []);
  useEffect(() => { load().catch(fail); }, [load]);
  useEffect(() => { if (android) void playBillingAvailable().then(setPlay); }, [android]);
  // Après un paiement par carte ou une déclaration, on rafraîchit l'état jusqu'à la confirmation.
  const polling = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!(cardDone || b?.pending)) return;
    polling.current = setInterval(() => { if (document.visibilityState === 'visible') void load().catch(() => undefined); }, cardDone ? 4000 : 30000);
    return () => { if (polling.current) clearInterval(polling.current); };
  }, [cardDone, b?.pending, load]);
  useEffect(() => { if (b?.plan === 'pro' && cardDone && b.source === 'paddle') setCardDone(false); }, [b, cardDone]);

  const payCard = async () => {
    if (!b?.methods.card) return;
    setError(null); setBusy(true);
    try {
      const co = await api<{ env: string; clientToken: string; priceId: string; customData: Record<string, string>; email: string | null }>('/billing/card/checkout', {});
      const P = await loadPaddle(co.env, co.clientToken, name => { if (name === 'checkout.completed') setCardDone(true); });
      P.Checkout.open({
        items: [{ priceId: co.priceId, quantity: 1 }], customData: co.customData, ...(co.email ? { customer: { email: co.email } } : {}),
        settings: { displayMode: 'overlay', theme: 'light', locale: locale === 'zh' ? 'zh-Hans' : locale, allowLogout: false },
      });
    } catch (x) { fail(x); } finally { setBusy(false); }
  };
  const payPlay = async () => {
    const g = b?.methods.googlePlay; if (!g) return;
    setError(null); setBusy(true);
    try {
      const token = await playSubscribe(g.productId, g.basePlanId, g.accountId);
      if (token) { await api('/billing/google-play/verify', { purchaseToken: token, productId: g.productId }); await load(); }
    } catch (x) { fail(x); } finally { setBusy(false); }
  };
  const restorePlay = async () => {
    const g = b?.methods.googlePlay; if (!g) return;
    setError(null); setBusy(true);
    try {
      const token = await playExistingToken(g.productId);
      if (!token) throw new ApiError('invalid_purchase', 404);
      await api('/billing/google-play/verify', { purchaseToken: token, productId: g.productId }); await load();
    } catch (x) { fail(x); } finally { setBusy(false); }
  };
  const declare = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      await api('/billing/orange-money', { months: om.months, amount: Number(om.amount.replace(/\D/g, '')), transactionRef: om.ref.trim(), senderPhone: om.phone.replace(/[\s.-]/g, '') });
      setOm({ months: 1, amount: '', ref: '', phone: om.phone }); setOmOpen(false); await load();
    } catch (x) { fail(x); } finally { setBusy(false); }
  };
  const copy = async (n: string) => { try { await navigator.clipboard.writeText(n); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* sélection manuelle */ } };

  const pro = b?.plan === 'pro';
  const renewing = pro && b?.autoRenew;
  const via = b?.source === 'google_play' ? t.payViaPlay : b?.source === 'paddle' ? t.payViaCard : b?.source === 'orange_money' ? t.payViaOm : null;
  const showWebMethods = !!b && b.inCouple && !app && !renewing;
  const showPlay = !!b && b.inCouple && android && play && !!b.methods.googlePlay && !renewing;

  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.subTitle}</h1></header>
      {trial && b?.plan !== 'pro' && <section className={`trial-banner${trial.over ? ' over' : ''}`} role="status">
        <p>⚠️ {trialText(t, trial)}</p>
        <div className="trial-bar" aria-hidden="true"><span style={{ width: `${Math.round(trial.progress * 100)}%` }} /></div>
        <small>{t.subTrialDay.replace('{n}', String(trial.day)).replace('{t}', String(trial.days))} · {t.subTrialShared}</small>
      </section>}

      <section className="card premium-card" aria-labelledby="pro-title">
        <p className="row"><strong id="pro-title" className="pro-name">GUIGGOL Pro</strong>{pro && <span className="badge pro-on">✓ {t.payProActive}</span>}</p>
        <p className="premium-price"><strong>{priceLabel(locale)}</strong> <span className="muted">{t.subPrice}</span></p>
        {pro ? <div className="pay-status" role="status">
          <p><strong>{(renewing ? t.payRenewsOn : b?.source === 'orange_money' ? t.payEndsOn : t.payActiveUntil).replace('{date}', fmt(b?.endsAt ?? null))}</strong></p>
          {via && <p className="muted small">{t.payVia.replace('{m}', via)}</p>}
        </div> : <p className="muted">{t.subText}</p>}
        {b?.plan === 'expired' && <p className="info-box warn">{t.payExpired}</p>}
        <ul className="pro-list">{[t.subIncl1, t.subIncl2, t.subIncl3, t.subIncl4].map(x => <li key={x}>✓ {x}</li>)}</ul>
        {!pro && trial?.endsAt && <p className="small">{t.subTrialEnds.replace('{date}', trial.endsAt.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }))}</p>}
        <p className="info-box">{t.subPayLater}</p>
      </section>

      {b && !b.inCouple && <p className="info-box">{t.payNeedCouple}</p>}

      {renewing && <section className="card stack">
        {b?.source === 'google_play' && b.methods.googlePlay && <button type="button" className="ghost" onClick={() => void playManage(b.methods.googlePlay!.productId)}>{t.payPlayManage}</button>}
        {b?.source === 'paddle' && <p className="muted small">{t.payCardManage}</p>}
      </section>}

      {showPlay && <section className="card stack pay-methods" aria-label={t.payChoose}>
        <h2>{pro ? t.payExtend : t.payChoose}</h2>
        <button type="button" onClick={() => void payPlay()} disabled={busy}>{t.payPlayBtn}</button>
        <p className="muted small">{t.payPlayHint}</p>
        <button type="button" className="link" onClick={() => void restorePlay()} disabled={busy}>{t.payPlayRestore}</button>
      </section>}

      {showWebMethods && (b.methods.card || b.methods.orangeMoney) && <section className="card stack pay-methods" aria-label={t.payChoose}>
        <h2>{pro ? t.payExtend : t.payChoose}</h2>
        {b.pending && <p className="info-box" role="status">⏳ {t.payOmPending.replace('{ref}', b.pending.transactionRef)}</p>}
        {b.rejected && <p className="info-box warn" role="alert">{t.payOmRejected.replace('{ref}', b.rejected.transactionRef).replace('{reason}', b.rejected.reason ?? '')}</p>}
        {cardDone && <p className="info-box" role="status">✓ {t.payCardDone}</p>}

        {b.methods.card && !pro && <div className="pay-method">
          <button type="button" onClick={() => void payCard()} disabled={busy || cardDone}>💳 {t.payCardBtn}</button>
          <p className="muted small">{t.payCardHint}</p>
          {b.methods.card.env === 'sandbox' && <p className="small test-mode">{t.payCardTest}</p>}
        </div>}

        {b.methods.orangeMoney && !b.pending && <div className="pay-method">
          <button type="button" className={omOpen ? 'ghost' : 'om-btn'} aria-expanded={omOpen} onClick={() => setOmOpen(o => !o)}>📱 {t.payOmBtn}</button>
          {omOpen && <form className="stack om-form" onSubmit={declare}>
            <ol className="om-steps">
              <li>{t.payOmStep1}<span className="om-number"><strong>{prettyPhone(b.methods.orangeMoney.number)}</strong>
                <button type="button" className="ghost small-btn" onClick={() => void copy(b.methods.orangeMoney!.number)}>{copied ? `✓ ${t.payOmCopied}` : t.payOmCopy}</button></span></li>
              <li>{t.payOmStep2}</li>
              <li>{t.payOmStep3}</li>
            </ol>
            <label>{t.payOmMonths}
              <select value={om.months} onChange={e => setOm({ ...om, months: Number(e.target.value) })}>
                {Array.from({ length: b.maxMonths }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>{t.payOmAmount}<input inputMode="numeric" autoComplete="off" value={om.amount} onChange={e => setOm({ ...om, amount: e.target.value.replace(/[^\d\s]/g, '') })} required /></label>
            <label>{t.payOmRef}<input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={48} value={om.ref} onChange={e => setOm({ ...om, ref: e.target.value })} required /></label>
            <label>{t.payOmPhone}<input type="tel" inputMode="tel" autoComplete="tel" value={om.phone} onChange={e => setOm({ ...om, phone: e.target.value })} required /></label>
            <button disabled={busy || !om.amount.replace(/\D/g, '') || om.ref.trim().length < 4}>{t.payOmSend}</button>
            <p className="muted small">{t.payOmNoAuto}</p>
          </form>}
        </div>}
      </section>}

      <ErrorText code={error} />
      <p className="muted small center">{t.payReminder}</p>
      {b?.admin && !app && <p className="center"><Link href="/admin/paiements" className="link">{t.payAdminLink} ›</Link></p>}
    </AppShell>
  );
}
