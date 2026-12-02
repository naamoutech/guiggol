'use client';
// Au démarrage : service worker (installation, ouverture sans réseau) et choix de langue obligatoire (D-029).
// Dans l'appli Android/iOS (D-087) : retour de la connexion Google/Apple/Facebook et notifications natives.
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useI18n } from '../lib/i18n';
import { registerServiceWorker } from '../lib/install';
import { api, flow } from '../lib/api';
import { isNativeApp, nativeApp, nativeBrowser, parseAuthReturn } from '../lib/native';
import { initNativePush } from '../lib/push';

let nativeBooted = false;
function bootNative(go: (url: string) => void) {
  if (nativeBooted || !isNativeApp()) return;
  nativeBooted = true;
  const seen = new Set<string>(); // le même lien peut arriver deux fois (démarrage + événement)
  const onUrl = async (url: string) => {
    const r = parseAuthReturn(url);
    if (!r || seen.has(url)) return;
    seen.add(url);
    await nativeBrowser()?.close().catch(() => undefined);
    if ('error' in r) { go(`/connexion?oauth_error=${r.error}`); return; }
    try { const { next } = await api<{ next: string }>('/auth/oauth/app/finish', { h: r.h }); window.location.assign(next); }
    catch { go('/connexion?oauth_error=state'); }
  };
  const app = nativeApp();
  if (app) {
    void Promise.resolve(app.addListener('appUrlOpen', e => void onUrl(e.url))).catch(() => undefined);
    // Appli fermée par le système pendant la connexion : elle redémarre avec le lien de retour.
    void app.getLaunchUrl().then(l => { if (l?.url) void onUrl(l.url); }).catch(() => undefined);
  }
  initNativePush(go);
}

export function Boot() {
  const { chosen } = useI18n(); const path = usePathname(); const router = useRouter();
  useEffect(() => { registerServiceWorker(); bootNative(url => router.push(url)); }, [router]);
  useEffect(() => {
    if (chosen !== false || path === '/langue') return;
    // Le jeton d'invitation reste dans l'onglet : il ne doit jamais passer dans une adresse envoyée au serveur.
    const hash = window.location.hash.slice(1);
    if (path === '/rejoindre' && /^[A-Za-z0-9_-]{32,64}$/.test(hash)) flow.set('invite', hash);
    router.replace(`/langue?next=${encodeURIComponent(path)}`);
  }, [chosen, path, router]);
  return null;
}
