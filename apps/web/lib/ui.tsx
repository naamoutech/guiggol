'use client';
import { useI18n, type Locale } from './i18n';

export function Header() {
  const { locale, setLocale, s } = useI18n();
  const names: Record<Locale, string> = { fr: 'FR', en: 'EN', zh: '中文' };
  return (
    <>
      <div className="langs" role="group" aria-label="Langue / Language / 语言">
        {(Object.keys(names) as Locale[]).map(l => <button key={l} type="button" aria-pressed={locale === l} onClick={() => setLocale(l)}>{names[l]}</button>)}
      </div>
      <p className="brand">GUIGGOL</p>
      <p className="tagline">{s.brand.tagline}</p>
    </>
  );
}

export function ErrorText({ code }: { code: string | null }) {
  const { err } = useI18n();
  return code ? <p className="error" role="alert">{err(code)}</p> : null;
}
