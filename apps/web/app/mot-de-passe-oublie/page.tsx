'use client';
// Mot de passe oublié (B-11) : 1) e-mail ou numéro → code ; 2) code + nouveau mot de passe.
// Le serveur répond pareil que le compte existe ou non ; après le changement, les autres appareils sont déconnectés.
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../lib/api';
import { CountrySelect } from '../../lib/countries';
import { PasswordInput } from '../../lib/fields';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage } from '../../lib/ui';
import { useIdentifierTexts } from '../../lib/social';

export default function Recover() {
  const { t, s, locale } = useI18n(); const id = useIdentifierTexts(); const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [f, setF] = useState({ identifier: '', country: 'GN', code: '', password: '' });
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [wait, setWait] = useState(0);
  useEffect(() => { try { const v = new URLSearchParams(location.search).get('id'); if (v) setF(x => ({ ...x, identifier: v })); } catch { /* ignoré */ } }, []);
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id); }, [wait]);
  const run = async (fn: () => Promise<void>) => { setError(null); setBusy(true); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); } };

  const start = (e?: FormEvent) => { e?.preventDefault(); void run(async () => { await api('/auth/recover/start', { identifier: f.identifier, country: f.country, locale }); setStep(2); setWait(60); }); };
  const finish = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    await api('/auth/recover/finish', { identifier: f.identifier, country: f.country, code: f.code, password: f.password });
    router.replace('/accueil?recovered=1');
  }); };

  return (
    <PublicPage>
      <Header />
      <h1>{t.recoverTitle}</h1>
      {step === 1 && <form className="card" onSubmit={start}>
        <p className="muted">{id.recoverIntro}</p>
        <label>{id.identifier}<input type={id.inputType} value={f.identifier} onChange={e => setF({ ...f, identifier: e.target.value })} required autoComplete="username" /></label>
        {id.whatsapp && <label>{t.country}
          <CountrySelect value={f.country} onChange={c => setF({ ...f, country: c })} />
        </label>}
        <ErrorText code={error} />
        <button disabled={busy}>{t.sendCode}</button>
      </form>}
      {step === 2 && <form className="card" onSubmit={finish}>
        <p className="muted">{s.auth.codeSent}</p>
        <label>{t.code}<input className="code" value={f.code} onChange={e => setF({ ...f, code: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" /></label>
        <label>{t.newPassword}<PasswordInput value={f.password} onChange={v => setF(x => ({ ...x, password: v }))} required minLength={8} autoComplete="new-password" /></label>
        <ErrorText code={error} />
        <button disabled={busy || f.code.length !== 6}>{t.setPassword}</button>
        {wait > 0 ? <p className="muted">{s.auth.resendIn.replace('{seconds}', String(wait))}</p> : <button type="button" className="link" onClick={() => start()}>{t.resend}</button>}
      </form>}
      <Link className="link" href="/connexion">{t.back}</Link>
    </PublicPage>
  );
}
