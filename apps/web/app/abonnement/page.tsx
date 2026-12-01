'use client';
// Notre abonnement (D-053) : forfait Pro du couple, 10 jours d'essai gratuit depuis la création du compte.
// Le paiement n'est pas encore ouvert : rien n'est facturé et l'accès reste complet en attendant.
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell } from '../../lib/ui';
import { useTrial, trialText } from '../../lib/trial';

export default function Abonnement() {
  const { t, locale } = useI18n();
  const { me } = useMe();
  const trial = useTrial(me);
  const end = trial?.endsAt ?? null;
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.subTitle}</h1></header>
      {trial && <section className={`trial-banner${trial.over ? ' over' : ''}`} role="status">
        <p>⚠️ {trialText(t, trial)}</p>
        <div className="trial-bar" aria-hidden="true"><span style={{ width: `${Math.round(trial.progress * 100)}%` }} /></div>
        <small>{t.subTrialDay.replace('{n}', String(trial.day)).replace('{t}', String(trial.days))} · {t.subTrialShared}</small>
      </section>}
      <section className="card premium-card" aria-labelledby="pro-title">
        <p className="row"><strong id="pro-title" className="pro-name">GUIGGOL Pro</strong><span className="badge soon-badge">{t.premiumSoon}</span></p>
        <p className="premium-price"><strong>4,99 $</strong> <span className="muted">{t.subPrice}</span></p>
        <p className="muted">{t.subText}</p>
        <ul className="pro-list">{[t.subIncl1, t.subIncl2, t.subIncl3, t.subIncl4].map(x => <li key={x}>✓ {x}</li>)}</ul>
        {end && <p className="small">{t.subTrialEnds.replace('{date}', end.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }))}</p>}
        <p className="info-box">{t.subPayLater}</p>
      </section>
    </AppShell>
  );
}
