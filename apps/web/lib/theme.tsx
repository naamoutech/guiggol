'use client';
// Les 5 apparences (Jour par défaut). Choix gardé sur l'appareil ; appliqué avant l'affichage par THEME_BOOT (pas de flash).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export const THEMES = ['jour', 'nuit', 'ete', 'hiver', 'printemps'] as const;
export type Theme = (typeof THEMES)[number];
/** Pastilles d'aperçu et couleur de la barre du navigateur, comme dans le prototype. */
export const THEME_META: Record<Theme, { sw: [string, string, string]; bar: string }> = {
  jour: { sw: ['#FFF9F7', '#D52C78', '#4A1232'], bar: '#4A1232' },
  nuit: { sw: ['#140B12', '#D9B56C', '#F0588F'], bar: '#140B12' },
  ete: { sw: ['#EFFBF9', '#0A7268', '#C2335C'], bar: '#0A7268' },
  hiver: { sw: ['#FBFAFC', '#C2286A', '#1D1E45'], bar: '#1D1E45' },
  printemps: { sw: ['#F6F2FF', '#6A43D6', '#C23A66'], bar: '#6A43D6' },
};
const KEY = 'guiggol.theme';

/** Script exécuté dans <head> avant le rendu. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(${JSON.stringify(THEMES)}.indexOf(t)<0)t='jour';document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='jour';}`;

const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('jour');
  useEffect(() => { const t = document.documentElement.dataset.theme as Theme; if (THEMES.includes(t)) setThemeState(t); }, []);
  const setTheme = (t: Theme) => {
    setThemeState(t); document.documentElement.dataset.theme = t;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_META[t].bar);
    try { localStorage.setItem(KEY, t); } catch { /* ignoré */ }
  };
  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}
export function useTheme() { const c = useContext(Ctx); if (!c) throw new Error('ThemeProvider manquant'); return c; }
