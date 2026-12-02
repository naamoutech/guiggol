'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';
import { MusicButton } from '../../lib/music';
import { PulseCard } from '../../lib/pulse';
import { Avatar } from '../../lib/avatar';
import { PushCard } from '../../lib/push-card';
import { refreshPush } from '../../lib/push';
import { canShare as canShareNow, shareSheet } from '../../lib/native';
import { TogetherCard, DailyCard } from '../../lib/together';
import { useTrial, trialText } from '../../lib/trial';

function Home() {
  const { t, s, locale } = useI18n(); const q = useSearchParams();
  const { me, error, reload, setError } = useMe();
  const trial = useTrial(me);
  const [since, setSince] = useState(''); const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null); const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(canShareNow()); void refreshPush(); }, []);
  // Le QR code est dessiné sur l'appareil : le lien (et son jeton) ne part vers aucun service extérieur.
  useEffect(() => { if (link) QRCode.toDataURL(link, { margin: 0, width: 368, errorCorrectionLevel: 'M', color: { dark: '#1A0F15', light: '#FFFFFF' } }).then(setQr, () => setQr(null)); }, [link]);

  const run = (fn: () => Promise<unknown>) => async () => { setError(null); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } };
  const createCouple = run(async () => { await api('/couple', since ? { since } : {}); await reload(); });
  const invite = run(async () => { const r = await api<{ link: string }>('/couple/invitations', {}); setLink(r.link); setCopied(false); });
  const copy = run(async () => { if (link) { await navigator.clipboard.writeText(link); setCopied(true); } });
  const share = run(async () => { if (link) await shareSheet({ title: 'GUIGGOL', text: s.couple.inviteTitle, url: link }); });

  if (!me) return <AppShell><ErrorText code={error} /><p className="muted">{t.loading}</p></AppShell>;
  const deadline = new Date(me.certification.deadline).toLocaleDateString(locale === 'zh' ? 'zh-CN' : locale, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <AppShell>
      <header className="page-head with-avatar">
        <Link href="/profil" className="head-avatar" aria-label={t.avatarChange}><Avatar avatar={me.avatar} gender={me.gender} size={52} /></Link>
        <h1>{t.hello} {me.displayName}</h1>
      </header>
      <div className="home-bar">
        {trial && <Link href="/abonnement" className={`pro-chip${trial.over ? ' over' : ''}`} aria-label={`${t.subTitle} : ${trialText(t, trial)}`}>
          <span className="pro-badge">PRO</span>
          <span className="pro-left">{trial.over ? t.proOver : trial.d >= 1 ? t.proLeftD.replace('{d}', String(trial.d)).replace('{h}', String(trial.h)) : t.proLeftH.replace('{h}', String(trial.h)).replace('{m}', String(trial.m).padStart(2, '0'))}</span>
        </Link>}
        <MusicButton />
      </div>
      {me.couple?.partner && <PushCard compact />}
      {me.couple?.partner && <PulseCard partner={me.couple.partner.displayName} />}
      {me.couple?.partner && <TogetherCard />}
      {me.couple?.partner && <DailyCard partner={me.couple.partner.displayName.split(' ')[0] ?? ''} />}
      <div className="quick-links">
        <Link href="/souvenirs" className="card souvenirs-link">
          <span className="souvenirs-icon" aria-hidden="true">📷</span>
          <span><strong>{t.mySouvenirs}</strong><small className="muted">{t.memTitle}</small></span>
          <span className="souvenirs-more">›</span>
        </Link>
        {me.couple?.partner && <Link href="/projets" className="card souvenirs-link">
          <span className="souvenirs-icon" aria-hidden="true">🗺️</span>
          <span><strong>{t.projTitle}</strong><small className="muted">{t.projLink}</small></span>
          <span className="souvenirs-more">›</span>
        </Link>}
        {me.couple?.partner && <Link href="/dates" className="card souvenirs-link">
          <span className="souvenirs-icon" aria-hidden="true">📅</span>
          <span><strong>{t.datesTitle}</strong><small className="muted">{t.togNext}</small></span>
          <span className="souvenirs-more">›</span>
        </Link>}
      </div>
      {q.get('recovered') && <p className="ok" role="status">✓ {t.recoverDone}</p>}

      {(me.certification.verified || me.certification.open !== false) && <section className="card soft" aria-live="polite">
        {me.certification.verified ? <p className="ok">✓ {t.certified}</p>
          : me.certification.canWrite ? <p className="muted">{t.certify} {deadline}.</p>
          : <p className="error">{t.certifyLocked}</p>}
      </section>}

      <section className="card">
        {!me.couple && <>
          <p>{t.noCouple}</p>
          <p className="muted">{s.couple.separateAccounts}</p>
          <label>{t.since}<input type="date" value={since} onChange={e => setSince(e.target.value)} /></label>
          <button onClick={createCouple}>{t.createCouple}</button>
        </>}
        {me.couple && !me.couple.partner && <>
          <h2>{s.couple.inviteTitle}</h2>
          <p className="muted">{t.waitingPartner}</p>
          {!link && <button onClick={invite}>{t.invite}</button>}
          {link && <>
            <p className="invite">{link}</p>
            {qr && <img className="qr" src={qr} alt={t.qrAlt} width={208} height={208} />}
            <p className="muted">{t.scanQr} {t.linkValid}</p>
            <div className="row">
              <button className="ghost" onClick={copy}>{copied ? t.copied : t.copy}</button>
              {canShare && <button onClick={share}>{t.share}</button>}
            </div>
          </>}
        </>}
        {me.couple?.partner && <p>♥ {t.with} <strong>{me.couple.partner.displayName}</strong></p>}
        <ErrorText code={error} />
      </section>
    </AppShell>
  );
}
export default function Accueil() { return <Suspense><Home /></Suspense>; }
