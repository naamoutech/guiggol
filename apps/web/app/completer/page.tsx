'use client';
import { AvatarPicker, signOf } from '../../lib/avatar';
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
  const [f, setF] = useState<{ displayName: string; birthDate: string; country: string; acceptedTerms: boolean; gender: '' | 'male' | 'female'; avatar: string | null }>({ displayName: '', birthDate: '', country: 'GN', acceptedTerms: false, gender: '', avatar: null });
  useEffect(() => { setF(x => ({ ...x, country: defaultCountry() })); }, []);
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ provider: keyof typeof NAMES; displayName: string }>('/auth/oauth/pending')
      .then(r => { setProvider(r.provider); setF(x => ({ ...x, displayName: r.displayName })); }, () => router.replace('/connexion?oauth_error=oauth_expired'));
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try { const { gender, avatar, ...rest } = f; await api('/auth/oauth/complete', { ...rest, ...(gender ? { gender } : {}), ...(avatar ? { avatar } : {}) }); router.replace(flow.get('invite') ? '/rejoindre' : '/accueil'); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); }
  }
  if (!provider) return <PublicPage><p className="muted">{t.loading}</p></PublicPage>;
  return (
    <PublicPage>
      <Header />
      <h1 className="pub-title">{t.completeTitle}</h1>
      <form className="card" onSubmit={submit}>
        <p className="muted">{t.completeHint.replace('{p}', NAMES[provider])}</p>
        <label>{t.name}<input value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} required maxLength={60} autoComplete="given-name" /></label>
        <div className="form-row">
          <label>{t.country}<CountrySelect value={f.country} onChange={c => setF({ ...f, country: c })} /></label>
          <label>{s.auth.birthDate}<BirthDateInput value={f.birthDate} onChange={v => setF(x => ({ ...x, birthDate: v }))} /></label>
        </div>
        <p className="muted small">{s.auth.adultOnly}</p>
        <fieldset className="gender">
          <legend>{t.gender}</legend>
          <label className={`gender-opt${f.gender === 'female' ? ' on' : ''}`}><input type="radio" name="gender" value="female" checked={f.gender === 'female'} onChange={() => setF({ ...f, gender: 'female' })} required />{t.female}</label>
          <label className={`gender-opt${f.gender === 'male' ? ' on' : ''}`}><input type="radio" name="gender" value="male" checked={f.gender === 'male'} onChange={() => setF({ ...f, gender: 'male' })} />{t.male}</label>
        </fieldset>
        <fieldset className="avatar-field"><legend>{t.avatarTitle}</legend><p className="muted small">{t.avatarHint}</p>
          <AvatarPicker value={f.avatar} onChange={v => setF(x => ({ ...x, avatar: v }))} gender={f.gender || null} suggested={signOf(f.birthDate)} t={t} />
        </fieldset>
        <label className="check"><input type="checkbox" checked={f.acceptedTerms} onChange={e => setF({ ...f, acceptedTerms: e.target.checked })} required />{s.auth.acceptTerms}</label>
        <ErrorText code={error} />
        <button disabled={busy}>{t.confirm}</button>
      </form>
    </PublicPage>
  );
}
