'use client';
// Profil : apparence (5), e-mail et numéro (changement vérifié, B-11), appareils connectés (B-10),
// confidentialité (export, séparation, suppression : B-19 à B-21), installation de l'appli (B-13), déconnexion. Pas de choix de langue ici (D-029).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { THEMES, THEME_META, useTheme } from '../../lib/theme';
import { InstallCard } from '../../lib/install';
import { AppShell, ErrorText } from '../../lib/ui';
import { useIdentifierTexts } from '../../lib/social';

type Session = { id: string; device: string; createdAt: string; current: boolean };
type Ch = { kind: 'email' | 'phone'; masked: string };

export default function Profil() {
  const { t, s } = useI18n(); const id = useIdentifierTexts(); const router = useRouter(); const { theme, setTheme } = useTheme();
  const { me, error, setError } = useMe();
  const [sessions, setSessions] = useState<Session[]>([]); const [channels, setChannels] = useState<Ch[]>([]);
  const [change, setChange] = useState<{ step: 0 | 1 | 2; identifier: string; country: string; code: string }>({ step: 0, identifier: '', country: 'GN', code: '' });
  const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setSessions(await api<Session[]>('/sessions')); setChannels(await api<Ch[]>('/account/channels')); }
    catch (x) { if (!(x instanceof ApiError && x.status === 401)) setError(x instanceof ApiError ? x.code : 'default'); }
  }, [setError]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => { setError(null); setBusy(true); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); } };
  const revoke = (id: string) => run(async () => { await api(`/sessions/${id}`, undefined, 'DELETE'); await load(); });
  const logout = () => run(async () => { await api('/auth/logout', {}); router.replace('/connexion'); });
  const startChange = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api('/account/channel/start', { identifier: change.identifier, country: change.country }); setChange({ ...change, step: 2 }); }); };
  const confirmChange = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    await api('/account/channel/confirm', { identifier: change.identifier, country: change.country, code: change.code });
    setChange({ step: 0, identifier: '', country: 'GN', code: '' }); setDone(true); await load();
  }); };
  const onKey = (e: React.KeyboardEvent, i: number) => { // flèches : sélection dans le groupe d'apparences
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return;
    e.preventDefault(); const n = THEMES[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : THEMES.length - 1)) % THEMES.length]!;
    setTheme(n); (document.getElementById(`th-${n}`) as HTMLElement | null)?.focus();
  };

  return (
    <AppShell>
      <h1>{t.tabProfile}</h1>
      {me && <p className="muted">{me.displayName}</p>}

      <section className="card" aria-labelledby="appearance-title">
        <h2 id="appearance-title">{t.appearance}</h2>
        <p className="muted">{t.appearanceHint}</p>
        <div className="themes" role="radiogroup" aria-labelledby="appearance-title">
          {THEMES.map((x, i) => (
            <button key={x} id={`th-${x}`} type="button" role="radio" aria-checked={theme === x} tabIndex={theme === x ? 0 : -1}
              className="theme-opt" onClick={() => setTheme(x)} onKeyDown={e => onKey(e, i)}>
              <span className="swatches" aria-hidden="true">{THEME_META[x].sw.map(c => <i key={c} style={{ background: c }} />)}</span>
              <span><strong>{t[`th_${x}`]}</strong><small>{t[`thd_${x}`]}</small></span>
            </button>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="channels-title">
        <h2 id="channels-title">{t.myChannels}</h2>
        {channels.map(c => <p key={c.kind} className="row"><span className="muted">{c.kind === 'email' ? t.email : t.phone}</span><span>{c.masked}</span></p>)}
        {done && <p className="ok" role="status">✓ {t.channelDone}</p>}
        {change.step === 0 && <button className="ghost" onClick={() => { setDone(false); setChange({ ...change, step: 1 }); }}>{t.changeChannel}</button>}
        {change.step === 1 && <form onSubmit={startChange} className="card soft">
          <label>{id.newChannel}<input type={id.inputType} value={change.identifier} onChange={e => setChange({ ...change, identifier: e.target.value })} required autoComplete="off" /></label>
          <label>{t.country}
            <select value={change.country} onChange={e => setChange({ ...change, country: e.target.value })}><option value="GN">{t.guinea}</option><option value="FR">{t.france}</option></select>
          </label>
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
            <span className="muted">{x.device.slice(0, 40)}{x.current ? ` (${t.thisDevice})` : ''}</span>
            {!x.current && <button className="link" onClick={() => revoke(x.id)}>{t.disconnect}</button>}
          </div>
        ))}
      </section>

      <section className="card" aria-labelledby="privacy-title">
        <h2 id="privacy-title">{t.privacy}</h2>
        <p className="muted">{t.privacyIntro}</p>
        <Link className="btn ghost" href="/confidentialite">{t.privacy}</Link>
      </section>

      <InstallCard />

      <p className="muted">{s.privacy.noE2EE}</p>
      <button className="ghost" onClick={logout}>{t.logout}</button>
    </AppShell>
  );
}
