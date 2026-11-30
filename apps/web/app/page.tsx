'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { PublicPage } from '../lib/ui';

export default function Home() {
  const router = useRouter(); const { t, chosen } = useI18n();
  useEffect(() => {
    if (!chosen) return; // Boot envoie d'abord vers /langue
    api('/me').then(() => router.replace('/accueil'), (x: unknown) => router.replace(x instanceof ApiError && x.status === 0 ? '/accueil' : '/inscription')); // sans réseau : l'accueil affiche l'état hors ligne
  }, [router, chosen]);
  return <PublicPage><p className="muted">{t.loading}</p></PublicPage>;
}
