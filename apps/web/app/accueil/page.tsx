'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Me } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText } from '../../lib/ui';

type Session = { id: string; device: string; createdAt: string; current: boolean };

export default function Accueil() {
  const { t, s, locale } = useI18n(); const router = useRouter();
  const [me, setMe] = useState<Me | null>(null); const [sessions, setSessions] = useState<Session[]>([]);
  const [since, setSince] = useState(''); const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false); const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setMe(await api<Me>('/me')); setSessions(await api<Session[]>('/sessions')); }
    catch (x) { if (x instanceof ApiError && x.status === 401) router.replace('/connexion'); else setError(x instanceof ApiError ? x.code : 'default'); }
  }, [router]);
  useEffect(() => { void load(); }, [load]);

  const run = (fn: () => Promise<unknown>) => async () => { setError(null); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } };
  const createCouple = run(async () => { await api('/couple', since ? { since } : {}); await load(); });
  const invite = run(async () => { const r = await api<{ link: string }>('/couple/invitations', {}); setLink(r.link); setCopied(false); });
  const copy = run(async () => { if (link) { await navigator.clipboard.writeText(link); setCopied(true); } });
  const share = run(async () => { if (link && navigator.share) await navigator.share({ title: 'GUIGGOL', text: s.couple.inviteTitle, url: link }); });
  const revoke = (id: string) => run(async () => { await api(`/sessions/${id}`, undefined, 'DELETE'); await load(); })();
  const logout = run(async () => { await api('/auth/logout', {}); router.replace('/connexion'); });

  if (!me) return <main><Header /><ErrorText code={error} /><p className="muted">{t.loading}</p></main>;
  const deadline = new Date(me.certification.deadline).toLocaleDateString(locale === 'zh' ? 'zh-CN' : locale, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <main>
      <Header />
      <h1>{t.hello} {me.displayName}</h1>
      <p className="tagline">{t.hook}</p>

      <section className="card soft" aria-live="polite">
        {me.certification.verified ? <p className="ok">✓ {t.certified}</p>
          : me.certification.canWrite ? <p className="muted">{t.certify} {deadline}.</p>
          : <p className="error">{t.certifyLocked}</p>}
      </section>

      <section className="card">
        {!me.couple && <>
          <p>{t.noCouple}</p>
          <p className="muted">{s.couple.separateAccounts}</p>
          <label>{t.since}<input type="date" value={since} onChange={e => setSince(e.target.value)} /></label>
          <button onClick={createCouple}>{t.createCouple}</button>
        </>}
        {me.couple && !me.couple.partner && <>
          <h2 style={{ margin: 0, fontSize: 'var(--g-text-section)', color: 'var(--g-plum)' }}>{s.couple.inviteTitle}</h2>
          <p className="muted">{t.waitingPartner}</p>
          {!link && <button onClick={invite}>{t.invite}</button>}
          {link && <>
            <p className="invite">{link}</p>
            <p className="muted">{t.linkValid}</p>
            <div className="row">
              <button className="ghost" onClick={copy}>{copied ? t.copied : t.copy}</button>
              {typeof navigator !== 'undefined' && 'share' in navigator && <button onClick={share}>{t.share}</button>}
            </div>
          </>}
        </>}
        {me.couple?.partner && <p>♥ {t.with} <strong>{me.couple.partner.displayName}</strong></p>}
        <ErrorText code={error} />
      </section>

      <section className="card">
        <strong>{t.devices}</strong>
        {sessions.map(x => (
          <div className="row" key={x.id}>
            <span className="muted">{x.device.slice(0, 40)}{x.current ? ` (${t.thisDevice})` : ''}</span>
            {!x.current && <button className="link" onClick={() => revoke(x.id)}>{t.disconnect}</button>}
          </div>
        ))}
      </section>

      <button className="ghost" onClick={logout}>{t.logout}</button>
    </main>
  );
}
