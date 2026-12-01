'use client';
// Les 3 apparences (D-042, Lavande par défaut). Choix gardé sur l'appareil ; appliqué avant l'affichage par THEME_BOOT (pas de flash).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export const THEMES = ['lavande', 'lagon', 'velours'] as const;
export type Theme = (typeof THEMES)[number];
/** Pastilles d'aperçu et couleur de la barre du navigateur, comme dans le prototype. */
export const THEME_META: Record<Theme, { sw: [string, string, string]; bar: string; music: string }> = {
  lavande: { sw: ['#F5F0FF', '#7A3FF0', '#F6A99D'], bar: '#7A3FF0', music: 'printemps' },
  lagon: { sw: ['#EEFBF9', '#2EC4B6', '#FF7E9D'], bar: '#21B3A5', music: 'ete' },
  velours: { sw: ['#1E0A17', '#F0458A', '#FFFFFF'], bar: '#1E0A17', music: 'nuit' },
};
const KEY = 'guiggol.theme';

/** Script exécuté dans <head> avant le rendu. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');var old={jour:'lavande',printemps:'lavande',hiver:'lavande',ete:'lagon',nuit:'velours'};if(old[t])t=old[t];if(${JSON.stringify(THEMES)}.indexOf(t)<0)t='lavande';document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='lavande';}`;

const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('lavande');
  useEffect(() => { const t = document.documentElement.dataset.theme as Theme; if (THEMES.includes(t)) setThemeState(t); }, []);
  const setTheme = (t: Theme) => {
    setThemeState(t); document.documentElement.dataset.theme = t;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_META[t].bar);
    try { localStorage.setItem(KEY, t); } catch { /* ignoré */ }
  };
  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}
/** Apparence suivante (Lavande → Lagon → Velours → Lavande). */
export const nextTheme = (t: Theme): Theme => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]!;

export function useTheme() { const c = useContext(Ctx); if (!c) throw new Error('ThemeProvider manquant'); return c; }
