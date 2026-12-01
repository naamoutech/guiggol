'use client';
// Un seul bouton pour l'apparence (D-042) : deux touches rapides passent à l'apparence suivante
// (Lavande → Lagon → Velours). Une seule touche affiche juste l'astuce, pour éviter les changements par erreur.
import { useRef, useState } from 'react';
import { useI18n } from './i18n';
import { useTheme, nextTheme, THEME_META } from './theme';

export function ThemeButton({ className = '' }: { className?: string }) {
  const { t } = useI18n(); const { theme, setTheme } = useTheme();
  const lastTap = useRef(0); const [hint, setHint] = useState(false);
  const name = t[`th_${theme}` as 'th_lavande'];
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 400) { lastTap.current = 0; setHint(false); setTheme(nextTheme(theme)); return; }
    lastTap.current = now; setHint(true); window.setTimeout(() => setHint(false), 1800);
  };
  return (
    <span className={`theme-btn-wrap ${className}`}>
      <button type="button" className="theme-btn" onClick={onTap} onKeyDown={e => { if (e.key === 'ArrowRight') setTheme(nextTheme(theme)); }}
        aria-label={t.themeBtn.replace('{name}', name)} title={t.themeHint}>
        <span className="swatches" aria-hidden="true">{THEME_META[theme].sw.map(c => <i key={c} style={{ background: c }} />)}</span>
        <span className="theme-name">{name}</span>
      </button>
      {hint && <span className="theme-hint" role="status">{t.themeHint}</span>}
    </span>
  );
}
