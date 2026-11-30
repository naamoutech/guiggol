'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, flow } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText } from '../../lib/ui';

export default function Signup() {
  const { t, s, locale } = useI18n(); const router = useRouter();
  const [f, setF] = useState({ displayName: '', identifier: '', country: 'GN', birthDate: '', password: '', acceptedTerms: false });
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string; checked?: boolean; type?: string } }) => setF({ ...f, [k]: e.target.type === 'checkbox' ? !!e.target.checked : e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      await api('/auth/signup', { ...f, locale });
      flow.set('identifier', f.identifier); flow.set('country', f.country);
      router.push('/code');
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); }
  }

  return (
    <main>
      <Header />
      <h1>{s.auth.signupTitle}</h1>
      <form className="card" onSubmit={submit}>
        <label>{t.name}<input value={f.displayName} onChange={set('displayName')} required maxLength={60} autoComplete="given-name" /></label>
        <label>{t.identifier}<input value={f.identifier} onChange={set('identifier')} required autoComplete="username" inputMode="email" placeholder="awa@exemple.com / 622 00 00 00" /></label>
        <label>{t.country}
          <select value={f.country} onChange={set('country')}><option value="GN">{t.guinea}</option><option value="FR">{t.france}</option></select>
        </label>
        <label>{s.auth.birthDate}<input type="date" value={f.birthDate} onChange={set('birthDate')} required /></label>
        <p className="muted">{s.auth.adultOnly}</p>
        <label>{s.auth.password}<input type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></label>
        <label className="check"><input type="checkbox" checked={f.acceptedTerms} onChange={set('acceptedTerms')} required />{s.auth.acceptTerms}</label>
        <ErrorText code={error} />
        <button disabled={busy}>{t.create}</button>
      </form>
      <Link className="link" href="/connexion">{t.haveAccount}</Link>
    </main>
  );
}
