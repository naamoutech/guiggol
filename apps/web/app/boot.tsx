'use client';
// Au démarrage : service worker (installation, ouverture sans réseau) et choix de langue obligatoire (D-029).
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useI18n } from '../lib/i18n';
import { registerServiceWorker } from '../lib/install';
import { flow } from '../lib/api';

export function Boot() {
  const { chosen } = useI18n(); const path = usePathname(); const router = useRouter();
  useEffect(() => { registerServiceWorker(); }, []);
  useEffect(() => {
    if (chosen !== false || path === '/langue') return;
    // Le jeton d'invitation reste dans l'onglet : il ne doit jamais passer dans une adresse envoyée au serveur.
    const hash = window.location.hash.slice(1);
    if (path === '/rejoindre' && /^[A-Za-z0-9_-]{32,64}$/.test(hash)) flow.set('invite', hash);
    router.replace(`/langue?next=${encodeURIComponent(path)}`);
  }, [chosen, path, router]);
  return null;
}
