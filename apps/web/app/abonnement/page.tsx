'use client';
// Notre abonnement (D-053) : forfait Pro du couple, 10 jours d'essai gratuit depuis la création du compte.
// Le paiement n'est pas encore ouvert : rien n'est facturé et l'accès reste complet en attendant.
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell } from '../../lib/ui';

export default function Abonnement() {
  const { t, locale } = useI18n();
  const { me } = useMe();
  const end = me?.trial ? new Date(me.trial.endsAt) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - Date.now()) / 86400_000) : null;
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.subTitle}</h1></header>
      {daysLeft !== null && <p className={`trial-banner${daysLeft <= 0 ? ' over' : ''}`} role="status">⚠️ {daysLeft > 0 ? t.subTrialLeft.replace('{n}', String(daysLeft)) : t.subTrialOver}</p>}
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
