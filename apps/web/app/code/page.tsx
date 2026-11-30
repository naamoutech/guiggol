'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, flow } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage } from '../../lib/ui';

export default function Code() {
  const { t, s, locale } = useI18n(); const router = useRouter();
  const [code, setCode] = useState(''); const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(60); const [busy, setBusy] = useState(false);
  const [identifier] = useState(() => flow.get('identifier') ?? ''); const [country] = useState(() => flow.get('country') ?? 'GN');
  useEffect(() => { if (!identifier) router.replace('/inscription'); }, [identifier, router]);
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id); }, [wait]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      await api('/auth/verify', { identifier, country, code });
      flow.del('identifier');
      const pending = flow.get('invite');
      router.replace(pending ? '/rejoindre' : '/accueil');
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); setCode(''); } finally { setBusy(false); }
  }
  async function resend() {
    setError(null);
    try { await api('/auth/resend', { identifier, country, locale }); setWait(60); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  }

  return (
    <PublicPage>
      <Header />
      <h1>{t.code}</h1>
      <form className="card" onSubmit={submit}>
        <p className="muted">{s.auth.codeSent}</p>
        <label>{t.code}<input className="code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" /></label>
        <ErrorText code={error} />
        <button disabled={busy || code.length !== 6}>{t.confirm}</button>
        {wait > 0 ? <p className="muted">{s.auth.resendIn.replace('{seconds}', String(wait))}</p> : <button type="button" className="link" onClick={resend}>{t.resend}</button>}
      </form>
    </PublicPage>
  );
}
