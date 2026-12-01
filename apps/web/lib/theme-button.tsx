'use client';
// Un seul bouton pour l'apparence (D-042, D-072) : une touche passe à l'apparence suivante
// (Lavande → Lagon → Velours) et affiche brièvement son nom.
import { useState } from 'react';
import { useI18n } from './i18n';
import { useTheme, nextTheme, THEME_META } from './theme';

export function ThemeButton({ className = '' }: { className?: string }) {
  const { t } = useI18n(); const { theme, setTheme } = useTheme();
  const [shown, setShown] = useState<string | null>(null);
  const name = t[`th_${theme}` as 'th_lavande'];
  const onTap = () => {
    const next = nextTheme(theme); setTheme(next);
    setShown(t[`th_${next}` as 'th_lavande']); window.setTimeout(() => setShown(null), 1500);
  };
  return (
    <span className={`theme-btn-wrap ${className}`}>
      <button type="button" className="theme-btn" onClick={onTap} onKeyDown={e => { if (e.key === 'ArrowRight') setTheme(nextTheme(theme)); }}
        aria-label={t.themeBtn.replace('{name}', name)} title={t.themeHint}>
        <span className="swatches" aria-hidden="true">{THEME_META[theme].sw.map(c => <i key={c} style={{ background: c }} />)}</span>
        <span className="theme-name">{name}</span>
      </button>
      {shown && <span className="theme-hint" role="status">{shown}</span>}
    </span>
  );
}
