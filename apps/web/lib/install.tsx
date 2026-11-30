'use client';
// Installation guidée de la PWA (B-13), adaptée à l'appareil :
// - Android / Chrome / Edge : vrai bouton « Installer » (événement beforeinstallprompt) ; sinon, la consigne du menu ⋮.
// - iPhone / iPad : Safari n'a pas de bouton d'installation ; on montre la consigne Partager → Sur l'écran d'accueil.
// - Déjà installée (mode standalone) : on le dit, sans rien proposer.
import { useEffect, useState } from 'react';
import { useI18n } from './i18n';

type Prompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
export type Platform = 'ios' | 'android' | 'desktop';

export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ios'; // iPadOS se présente comme un Mac
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

let deferred: Prompt | null = null; // l'événement arrive parfois avant l'affichage de l'écran
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as Prompt; window.dispatchEvent(new Event('guiggol-installable')); });
}

/** Enregistre le service worker une seule fois (production uniquement : en développement il gênerait le rechargement). */
export function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || location.hostname === 'localhost' && process.env.NODE_ENV !== 'production') return;
  navigator.serviceWorker.register('/sw.js').catch(() => { /* l'appli marche sans */ });
}

export function InstallCard() {
  const { t } = useI18n();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [installed, setInstalled] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    setPlatform(detectPlatform(navigator.userAgent, navigator.maxTouchPoints));
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setCanPrompt(!!deferred);
    const ready = () => setCanPrompt(true), done = () => { setInstalled(true); setCanPrompt(false); };
    window.addEventListener('guiggol-installable', ready); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('guiggol-installable', ready); window.removeEventListener('appinstalled', done); };
  }, []);

  if (!platform) return null;
  const install = async () => { if (!deferred) return; await deferred.prompt(); const r = await deferred.userChoice; deferred = null; setCanPrompt(false); if (r.outcome === 'accepted') setInstalled(true); };
  const hint = platform === 'ios' ? t.installIos : platform === 'android' ? t.installAndroid : t.installDesktop;

  return (
    <section className="card" aria-labelledby="install-title" data-platform={platform}>
      <h2 id="install-title">{t.installTitle}</h2>
      {installed ? <p className="ok">✓ {t.installed}</p> : <>
        {canPrompt && platform !== 'ios' && <button onClick={install}>{t.installBtn}</button>}
        <p className="muted install-hint">{hint}</p>
      </>}
    </section>
  );
}
