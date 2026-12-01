'use client';
// Champs faciles sur téléphone : mot de passe avec un œil (tous navigateurs, Samsung compris) et date de
// naissance saisie au clavier (JJ/MM/AAAA, chiffres seulement) ou choisie dans le calendrier.
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { useI18n } from './i18n';

type PwProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & { value: string; onChange: (v: string) => void };

export function PasswordInput({ value, onChange, ...rest }: PwProps) {
  const { t } = useI18n(); const [shown, setShown] = useState(false);
  return (
    <span className="field-btn">
      <input {...rest} type={shown ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className="field-icon" onClick={() => setShown(!shown)} aria-label={shown ? t.hidePassword : t.showPassword} aria-pressed={shown}>
        {shown
          ? <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3.2 3.8M6.6 7.6C4.4 9.2 3 12 3 12s4 6 9 6a9 9 0 0 0 4-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
          : <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2"/></svg>}
      </button>
    </span>
  );
}

/** Ordre des chiffres selon la langue : jour/mois/année (fr, en), année/mois/jour (zh). */
const ymdFirst = (l: string) => l === 'zh';

function isoToText(iso: string, zh: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return '';
  return zh ? `${m[1]}/${m[2]}/${m[3]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

/** Ajoute les barres au fil de la frappe : « 15031995 » → « 15/03/1995 ». */
export function mask(raw: string, zh: boolean): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  const parts = zh ? [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)] : [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)];
  return parts.filter(Boolean).join('/');
}

export function textToIso(text: string, zh: boolean): string {
  const d = text.replace(/\D/g, '');
  if (d.length !== 8) return '';
  const [y, m, day] = zh ? [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)] : [d.slice(4, 8), d.slice(2, 4), d.slice(0, 2)];
  const dt = new Date(Date.UTC(+y, +m - 1, +day));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +day || +y < 1900) return '';
  return `${y}-${m}-${day}`;
}

/** Date de naissance : value et onChange au format AAAA-MM-JJ ('' tant que la date n'est pas complète et valide). */
export function BirthDateInput({ value, onChange, id }: { value: string; onChange: (iso: string) => void; id?: string }) {
  const { t, locale } = useI18n(); const zh = ymdFirst(locale);
  const [text, setText] = useState(() => isoToText(value, zh));
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => { if (value && textToIso(text, zh) !== value) setText(isoToText(value, zh)); }, [value, zh]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = new Date();
  const max = new Date(Date.UTC(today.getFullYear() - 18, today.getMonth(), today.getDate())).toISOString().slice(0, 10);
  const complete = text.replace(/\D/g, '').length === 8;
  const invalid = complete && !textToIso(text, zh);

  const openCalendar = () => {
    const el = picker.current; if (!el) return;
    if (!el.value) el.value = value || `${today.getFullYear() - 25}-01-01`; // le calendrier s'ouvre près des bonnes années
    try { (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { el.focus(); el.click(); }
  };

  return (
    <>
      <span className="field-btn">
        <input id={id} value={text} inputMode="numeric" autoComplete="bday" placeholder={t.birthPlaceholder} maxLength={10} required
          aria-invalid={invalid || undefined}
          onChange={e => { const m = mask(e.target.value, zh); setText(m); onChange(textToIso(m, zh)); }} />
        <button type="button" className="field-icon" onClick={openCalendar} aria-label={t.openCalendar}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
        <input ref={picker} type="date" className="sr-picker" tabIndex={-1} aria-hidden="true" max={max} min="1900-01-01"
          onChange={e => { const iso = e.target.value; if (iso) { setText(isoToText(iso, zh)); onChange(iso); } }} />
      </span>
      {invalid && <span className="error" role="alert">{t.birthInvalid}</span>}
    </>
  );
}
