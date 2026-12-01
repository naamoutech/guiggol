'use client';
// Profil › Réglages (D-049) : compte, offre, apparence (5), e-mail et numéro (changement vérifié, B-11), appareils connectés (B-10),
// confidentialité (export, séparation, suppression : B-19 à B-21), installation de l'appli (B-13), déconnexion. Pas de choix de langue ici (D-029).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError } from '../../../lib/api';
import { CountrySelect } from '../../../lib/countries';
import { useI18n } from '../../../lib/i18n';
import { useMe } from '../../../lib/session';
import { ThemeButton } from '../../../lib/theme-button';
import { InstallCard } from '../../../lib/install';
import { AppShell, ErrorText } from '../../../lib/ui';
import { useIdentifierTexts } from '../../../lib/social';

type Session = { id: string; device: string; createdAt: string; current: boolean };
type Ch = { kind: 'email' | 'phone'; masked: string };
type Prefs = { messages: boolean; reminders: boolean; news: boolean; lockPreview: boolean; readReceipts: boolean };
const SUPPORT_EMAIL = 'support@guiggol.com';
const SUPPORT_PHONE = '+86 177 8610 2215';
const LANG = { fr: 'Français', en: 'English', zh: '中文' } as const;

/** Nom d'appareil lisible, sans citer de marque. */
function deviceKind(ua: string, t: { devPhone: string; devTablet: string; devComputer: string }) {
  if (/iPad|Tablet/i.test(ua)) return t.devTablet;
  if (/Mobile|Android|iPhone/i.test(ua)) return t.devPhone;
  return t.devComputer;
}

export default function Reglages() {
  const { t, s, locale } = useI18n(); const id = useIdentifierTexts(); const router = useRouter();
  const { me, error, setError } = useMe();
  const [sessions, setSessions] = useState<Session[]>([]); const [channels, setChannels] = useState<Ch[]>([]);
  const [change, setChange] = useState<{ step: 0 | 1 | 2; identifier: string; country: string; code: string }>({ step: 0, identifier: '', country: 'GN', code: '' });
  const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null); const [providers, setProviders] = useState<string[]>([]);
  const [exported, setExported] = useState(false);

  const load = useCallback(async () => {
    try {
      setSessions(await api<Session[]>('/sessions')); setChannels(await api<Ch[]>('/account/channels'));
      const st = await api<{ prefs: Prefs; providers: string[] }>('/account/settings'); setPrefs(st.prefs); setProviders(st.providers);
    }
    catch (x) { if (!(x instanceof ApiError && x.status === 401)) setError(x instanceof ApiError ? x.code : 'default'); }
  }, [setError]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => { setError(null); setBusy(true); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); } };
  const toggle = (k: keyof Prefs) => { if (!prefs) return; const next = { ...prefs, [k]: !prefs[k] }; setPrefs(next);
    api<Prefs>('/account/prefs', { [k]: next[k] }).then(setPrefs, x => { setPrefs(prefs); setError(x instanceof ApiError ? x.code : 'default'); }); };
  const exportData = () => run(async () => {
    const data = await api('/account/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `guiggol-export-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000); setExported(true);
  });
  const revoke = (id: string) => run(async () => { await api(`/sessions/${id}`, undefined, 'DELETE'); await load(); });
  const logout = () => run(async () => { await api('/auth/logout', {}); router.replace('/connexion'); });
  const startChange = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/account/channel/start', { identifier: change.identifier, country: change.country }); setChange({ ...change, step: 2 }); }); };
  const confirmChange = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    await api('/account/channel/confirm', { identifier: change.identifier, country: change.country, code: change.code });
    setChange({ step: 0, identifier: '', country: 'GN', code: '' }); setDone(true); await load();
  }); };

  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.settings}</h1>{me && <p className="muted">{me.displayName}</p>}</header>

      {me && <section className="card account-card" aria-label={t.myAccount}>
        <p className="account-name"><strong>{me.displayName}</strong>{me.certification.verified && <span className="badge ok-badge">✓ {t.certifiedShort}</span>}</p>
        <p className="muted small">{[LANG[locale], channels.find(c => c.kind === 'email')?.masked ?? channels[0]?.masked, providers.includes('google') ? t.linkedGoogle : null].filter(Boolean).join(' · ')}</p>
      </section>}

      <section className="card premium-card" aria-labelledby="premium-title">
        <p className="row"><strong id="premium-title">{t.premiumTitle}</strong><span className="badge soon-badge">{t.premiumSoon}</span></p>
        <p className="premium-price"><strong>4,99 $</strong> <span className="muted">{t.premiumPer}</span></p>
        <p className="muted small">{t.premiumText}</p>
      </section>

      <div className="appearance-row"><ThemeButton /></div>

      <section className="card" aria-labelledby="channels-title">
        <h2 id="channels-title">{t.myChannels}</h2>
        {channels.map(c => <p key={c.kind} className="row"><span className="muted">{c.kind === 'email' ? t.email : t.phone}</span><span>{c.masked}</span></p>)}
        {done && <p className="ok" role="status">✓ {t.channelDone}</p>}
        {change.step === 0 && <button className="ghost" onClick={() => { setDone(false); setChange({ ...change, step: 1 }); }}>{t.changeChannel}</button>}
        {change.step === 1 && <form onSubmit={startChange} className="card soft">
          <label>{id.newChannel}<input type={id.inputType} value={change.identifier} onChange={e => setChange({ ...change, identifier: e.target.value })} required autoComplete="off" /></label>
          {id.whatsapp && <label>{t.country}
            <CountrySelect value={change.country} onChange={c => setChange({ ...change, country: c })} />
          </label>}
          <div className="row"><button disabled={busy}>{t.sendCode}</button><button type="button" className="link" onClick={() => setChange({ ...change, step: 0 })}>{t.cancel}</button></div>
        </form>}
        {change.step === 2 && <form onSubmit={confirmChange} className="card soft">
          <p className="muted">{t.channelCodeSent}</p>
          <label>{t.code}<input className="code" value={change.code} onChange={e => setChange({ ...change, code: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" /></label>
          <div className="row"><button disabled={busy || change.code.length !== 6}>{t.confirm}</button><button type="button" className="link" onClick={() => setChange({ ...change, step: 0, code: '' })}>{t.cancel}</button></div>
        </form>}
        <ErrorText code={error} />
      </section>

      <section className="card" aria-labelledby="devices-title">
        <h2 id="devices-title">{t.devices}</h2>
        {sessions.map(x => (
          <div className="row" key={x.id}>
            <span>{deviceKind(x.device, t)}{x.current && <span className="muted"> · {t.thisDevice}</span>}</span>
            {!x.current && <button className="link danger-link" onClick={() => revoke(x.id)} disabled={busy}>{t.disconnect}</button>}
          </div>
        ))}
      </section>

      <section className="card" aria-labelledby="notif-title">
        <h2 id="notif-title">{t.notifTitle}</h2>
        {prefs ? ([['messages', t.notifMessages], ['reminders', t.notifReminders], ['news', t.notifNews], ['lockPreview', t.notifLock], ['readReceipts', t.notifRead]] as [keyof Prefs, string][]).map(([k, label]) => (
          <label className="switch-row" key={k}>
            <span>{label}</span>
            <input type="checkbox" role="switch" className="switch" checked={prefs[k]} onChange={() => toggle(k)} />
          </label>
        )) : <p className="muted">{t.loading}</p>}
        <p className="muted small">{t.notifHint}</p>
      </section>

      <p className="muted small center">{t.sessionNote}</p>

      <section className="card" aria-labelledby="privacy-title">
        <h2 id="privacy-title">{t.privacy}</h2>
        <p className="info-box">{s.privacy.noE2EE}</p>
        <button className="ghost" onClick={exportData} disabled={busy}>{s.privacy.exportData}</button>
        {exported && <p className="ok" role="status">✓ {t.exportDone}</p>}
        {me?.couple && <Link className="btn ghost" href="/confidentialite#leave-title">{s.couple.leave}</Link>}
        <Link className="btn ghost" href="/confidentialite">{t.privacyMore}</Link>
      </section>

      <section className="card" aria-labelledby="help-title">
        <h2 id="help-title">{t.helpTitle}</h2>
        <p className="muted small">{t.helpText}</p>
        <a className="btn ghost" href={`mailto:${SUPPORT_EMAIL}`}>{t.email} : {SUPPORT_EMAIL}</a>
        <a className="btn ghost" href={`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`}>{t.phone} : {SUPPORT_PHONE}</a>
      </section>

      <Link className="btn ghost" href="/aide">{t.faqTitle}</Link>
      <a className="link center" href={`https://guiggol.com/${locale === 'fr' ? 'conditions' : 'en/terms'}/`} target="_blank" rel="noopener noreferrer">{t.legalLinks}</a>

      <InstallCard />

      <ErrorText code={error} />
      <button className="ghost" onClick={logout} disabled={busy}>{t.logout}</button>
      <Link className="btn danger-btn" href="/confidentialite#delete-title">{s.privacy.deleteAccount}</Link>
    </AppShell>
  );
}
