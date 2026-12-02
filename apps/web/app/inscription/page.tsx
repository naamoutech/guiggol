'use client';
import { AvatarPicker, signOf } from '../../lib/avatar';
// Inscription (B-07) avec brouillon hors ligne (B-09, T-002) : sans réseau, aucun compte n'est créé ni simulé ;
// la saisie (sauf le mot de passe) reste sur l'appareil et revient à la prochaine ouverture.
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, flow, draft } from '../../lib/api';
import { CountrySelect, defaultCountry } from '../../lib/countries';
import { PasswordInput, BirthDateInput } from '../../lib/fields';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage, useOnline } from '../../lib/ui';
import { SocialButtons, useIdentifierTexts } from '../../lib/social';

type Form = { displayName: string; gender: '' | 'male' | 'female'; avatar: string | null; identifier: string; country: string; birthDate: string; password: string; acceptedTerms: boolean };
const EMPTY: Form = { displayName: '', gender: '', identifier: '', country: 'GN', birthDate: '', password: '', acceptedTerms: false, avatar: null };

export default function Signup() {
  const { t, s, locale } = useI18n(); const id = useIdentifierTexts(); const router = useRouter(); const online = useOnline();
  const [f, setF] = useState<Form>(EMPTY);
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'restored' | null>(null);
  // Déjà inscrit (D-079) : connecté sur cet appareil → on ouvre l'appli ; compte déjà utilisé ici → page de connexion.
  useEffect(() => {
    api('/me').then(() => router.replace('/accueil'), () => { try { if (localStorage.getItem('guiggol.hadAccount') === '1' && !new URLSearchParams(location.search).has('nouveau')) router.replace('/connexion'); } catch { /* ignoré */ } });
  }, [router]);
  useEffect(() => { const d = draft.read(); if (d) { setF({ ...EMPTY, ...d, password: '' }); setNotice('restored'); } else setF(x => ({ ...x, country: defaultCountry() })); }, []);
  const set = (k: keyof Form) => (e: { target: { value: string; checked?: boolean; type?: string } }) => setF({ ...f, [k]: e.target.type === 'checkbox' ? !!e.target.checked : e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null);
    const { password: _pw, ...keep } = f;
    if (!navigator.onLine) { draft.save(keep); setNotice('saved'); return; } // jamais de faux succès
    setBusy(true);
    try {
      const { gender, avatar, ...rest } = f;
      await api('/auth/signup', { ...rest, locale, ...(gender ? { gender } : {}), ...(avatar ? { avatar } : {}) });
      draft.clear(); setNotice(null);
      flow.set('identifier', f.identifier); flow.set('country', f.country);
      router.push('/code');
    } catch (x) {
      const code = x instanceof ApiError ? x.code : 'default';
      if (code === 'network') { draft.save(keep); setNotice('saved'); } else setError(code);
    } finally { setBusy(false); }
  }

  return (
    <PublicPage>
      <Header />
      <h1 className="pub-title">{s.auth.signupTitle}</h1>
      {notice === 'saved' && <p className="notice" role="status">{online ? t.retryNow : t.signupNeedsNetwork}</p>}
      {notice === 'restored' && <p className="notice" role="status">{t.draftRestored}</p>}
      <form className="card" onSubmit={submit}>
        <label>{t.name}<input value={f.displayName} onChange={set('displayName')} required maxLength={60} autoComplete="given-name" /></label>
        <label>{id.identifier}<input type={id.inputType} value={f.identifier} onChange={set('identifier')} required autoComplete="username" inputMode="email" placeholder={id.whatsapp ? 'awa@exemple.com / 622 00 00 00' : 'awa@exemple.com'} /></label>
        <label>{s.auth.password}<PasswordInput value={f.password} onChange={v => setF(x => ({ ...x, password: v }))} required minLength={8} autoComplete="new-password" /></label>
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
        <label className="check"><input type="checkbox" checked={f.acceptedTerms} onChange={set('acceptedTerms')} required />{s.auth.acceptTerms}</label>
        <ErrorText code={error} />
        <button disabled={busy}>{t.create}</button>
        <SocialButtons />
      </form>
      <Link className="link pub-alt" href="/connexion">{t.haveAccount}</Link>
    </PublicPage>
  );
}
