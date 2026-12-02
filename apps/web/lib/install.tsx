'use client';
// Installation guidée de la PWA (B-13), adaptée à l'appareil :
// - Android / Chrome / Edge : vrai bouton « Installer » (événement beforeinstallprompt) ; sinon, la consigne du menu ⋮.
// - iPhone / iPad : Safari n'a pas de bouton d'installation ; on montre la consigne Partager → Sur l'écran d'accueil.
// - Déjà installée (mode standalone) : on le dit, sans rien proposer.
import { useEffect, useState } from 'react';
import { useI18n } from './i18n';
import { isNativeApp } from './native';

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
  // Appli native : pas de service worker (la coque gère le hors-ligne et les notifications natives).
  if (isNativeApp()) { void navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => void r.unregister())).catch(() => undefined); return; }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || location.hostname === 'localhost' && process.env.NODE_ENV !== 'production') return;
  // Mises à jour automatiques : le navigateur ne garde pas sw.js en cache, on vérifie à chaque retour sur l'appli,
  // et dès qu'une nouvelle version prend la main, la page se recharge une fois (sauf pendant une saisie).
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => { if (document.visibilityState === 'visible') reg.update().catch(() => undefined); };
    document.addEventListener('visibilitychange', check);
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => { /* l'appli marche sans */ });
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return; // première installation : rien à recharger
    const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement || !!document.querySelector('dialog[open]');
    reloaded = true;
    if (typing) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') location.reload(); }, { once: true });
    else location.reload();
  });
}

export function InstallCard() {
  const { t } = useI18n();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [installed, setInstalled] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);
  const [native, setNative] = useState(false);

  useEffect(() => {
    if (isNativeApp()) { setNative(true); return; }
    setPlatform(detectPlatform(navigator.userAgent, navigator.maxTouchPoints));
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setCanPrompt(!!deferred);
    const ready = () => setCanPrompt(true), done = () => { setInstalled(true); setCanPrompt(false); };
    window.addEventListener('guiggol-installable', ready); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('guiggol-installable', ready); window.removeEventListener('appinstalled', done); };
  }, []);

  if (native || !platform) return null; // déjà l'appli du store : rien à installer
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
