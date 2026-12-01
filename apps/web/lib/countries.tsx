'use client';
// Liste de tous les pays, noms dans la langue de l'interface (Intl.DisplayNames du navigateur), triés.
import { useMemo } from 'react';
import { COUNTRY_CODES } from '../../../packages/shared/src/countries';
import { useI18n } from './i18n';

const INTL: Record<string, string> = { fr: 'fr', en: 'en', zh: 'zh-Hans' };

/** Pays proposé par défaut : celui de la langue du navigateur (« fr-FR » → FR), sinon la Guinée. */
export function defaultCountry(): string {
  if (typeof navigator === 'undefined') return 'GN';
  for (const tag of navigator.languages ?? [navigator.language]) {
    const region = tag.split('-').find((p, i) => i > 0 && /^[A-Z]{2}$/.test(p));
    if (region && (COUNTRY_CODES as readonly string[]).includes(region)) return region;
  }
  return 'GN';
}

export function CountrySelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const { locale } = useI18n();
  const options = useMemo(() => {
    const lang = INTL[locale] ?? 'en';
    let names: Intl.DisplayNames | null = null;
    try { names = new Intl.DisplayNames([lang], { type: 'region' }); } catch { /* très vieux navigateur : codes seuls */ }
    return COUNTRY_CODES.map(c => ({ c, n: names?.of(c) ?? c })).sort((a, b) => a.n.localeCompare(b.n, lang));
  }, [locale]);
  return (
    <select value={value} onChange={e => onChange(e.target.value)} autoComplete="country">
      {options.map(o => <option key={o.c} value={o.c}>{o.n}</option>)}
    </select>
  );
}
