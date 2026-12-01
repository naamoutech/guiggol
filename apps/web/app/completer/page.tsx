'use client';
// Nouveau compte venu de Facebook, Google ou Apple : la date de naissance (18+) et l'accord restent obligatoires (D-020).
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, flow } from '../../lib/api';
import { CountrySelect, defaultCountry } from '../../lib/countries';
import { BirthDateInput } from '../../lib/fields';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage } from '../../lib/ui';

const NAMES = { google: 'Google', facebook: 'Facebook', apple: 'Apple' } as const;

export default function Completer() {
  const { t, s } = useI18n(); const router = useRouter();
  const [provider, setProvider] = useState<keyof typeof NAMES | null>(null);
  const [f, setF] = useState({ displayName: '', birthDate: '', country: 'GN', acceptedTerms: false });
  useEffect(() => { setF(x => ({ ...x, country: defaultCountry() })); }, []);
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ provider: keyof typeof NAMES; displayName: string }>('/auth/oauth/pending')
      .then(r => { setProvider(r.provider); setF(x => ({ ...x, displayName: r.displayName })); }, () => router.replace('/connexion?oauth_error=oauth_expired'));
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try { await api('/auth/oauth/complete', f); router.replace(flow.get('invite') ? '/rejoindre' : '/accueil'); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); }
  }
  if (!provider) return <PublicPage><p className="muted">{t.loading}</p></PublicPage>;
  return (
    <PublicPage>
      <Header />
      <h1>{t.completeTitle}</h1>
      <form className="card" onSubmit={submit}>
        <p className="muted">{t.completeHint.replace('{p}', NAMES[provider])}</p>
        <label>{t.name}<input value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} required maxLength={60} autoComplete="given-name" /></label>
        <label>{t.country}
          <CountrySelect value={f.country} onChange={c => setF({ ...f, country: c })} />
        </label>
        <label>{s.auth.birthDate}<BirthDateInput value={f.birthDate} onChange={v => setF(x => ({ ...x, birthDate: v }))} /></label>
        <p className="muted">{s.auth.adultOnly}</p>
        <label className="check"><input type="checkbox" checked={f.acceptedTerms} onChange={e => setF({ ...f, acceptedTerms: e.target.checked })} required />{s.auth.acceptTerms}</label>
        <ErrorText code={error} />
        <button disabled={busy}>{t.confirm}</button>
      </form>
    </PublicPage>
  );
}
