'use client';
import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, ApiError, flow } from '../../lib/api';
import { CountrySelect } from '../../lib/countries';
import { PasswordInput } from '../../lib/fields';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage } from '../../lib/ui';
import { SocialButtons, useIdentifierTexts } from '../../lib/social';

function Login() {
  const { t, s } = useI18n(); const id = useIdentifierTexts(); const router = useRouter(); const q = useSearchParams();
  const [f, setF] = useState({ identifier: '', country: 'GN', password: '' });
  const [error, setError] = useState<string | null>(() => q.get('oauth_error')); const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try { await api('/auth/login', f); router.replace(flow.get('invite') ? '/rejoindre' : '/accueil'); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); }
  }

  return (
    <PublicPage>
      <Header />
      <h1>{s.auth.loginTitle}</h1>
      <form className="card" onSubmit={submit}>
        <label>{id.identifier}<input type={id.inputType} value={f.identifier} onChange={e => setF({ ...f, identifier: e.target.value })} required autoComplete="username" /></label>
        {id.whatsapp && <label>{t.country}
          <CountrySelect value={f.country} onChange={c => setF({ ...f, country: c })} />
        </label>}
        <label>{s.auth.password}<PasswordInput value={f.password} onChange={v => setF(x => ({ ...x, password: v }))} required autoComplete="current-password" /></label>
        <Link className="forgot-link" href={`/mot-de-passe-oublie${f.identifier ? `?id=${encodeURIComponent(f.identifier)}` : ''}`}>🔑 {t.forgot}</Link>
        <ErrorText code={error} />
        <button disabled={busy}>{t.login}</button>
        <SocialButtons />
      </form>
      <Link className="link" href="/inscription?nouveau=1">{t.noAccount}</Link>
    </PublicPage>
  );
}

export default function Connexion() { return <Suspense><Login /></Suspense>; }
