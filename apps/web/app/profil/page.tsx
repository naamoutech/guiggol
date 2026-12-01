'use client';
// Profil : carte d'identité et entrée « Réglages » (D-048). Les réglages sont sur une page à part
// pour qu'on ne modifie rien sans le vouloir en ouvrant l'onglet.
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';

export default function Profil() {
  const { t } = useI18n();
  const { me, error } = useMe();
  const initials = (me?.displayName ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');
  const partner = me?.couple?.partner;
  const daysLeft = me?.trial ? Math.ceil((new Date(me.trial.endsAt).getTime() - Date.now()) / 86400_000) : null;
  return (
    <AppShell>
      <header className="page-head"><h1>{t.tabProfile}</h1></header>
      <section className="card profile-id">
        <span className="avatar" aria-hidden="true">{initials || '♥'}</span>
        <div>
          <strong className="profile-name">{me?.displayName ?? '…'}</strong>
          {me?.gender && <small className="muted">{me.gender === 'female' ? t.female : t.male}</small>}
          {partner && <small className="muted">♥ {partner.displayName}</small>}
        </div>
      </section>
      <nav className="card menu-list" aria-label={t.tabProfile}>
        <Link href="/abonnement" className="menu-row">
          <span className="menu-emoji" aria-hidden="true">⭐</span>
          <span><strong>{t.subTitle}</strong><small className="muted">{t.subMenuHint}</small>
            {daysLeft !== null && <small className={`trial-warn${daysLeft <= 0 ? ' over' : ''}`}>⚠️ {daysLeft > 0 ? t.subTrialLeft.replace('{n}', String(daysLeft)) : t.subTrialOver}</small>}</span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
        <Link href="/profil/reglages" className="menu-row">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          <span><strong>{t.settings}</strong><small className="muted">{t.settingsHint}</small></span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
      </nav>
      <ErrorText code={error} />
    </AppShell>
  );
}
