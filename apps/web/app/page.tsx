'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';

export default function Home() {
  const router = useRouter(); const { t } = useI18n();
  useEffect(() => { api('/me').then(() => router.replace('/accueil'), () => router.replace('/inscription')); }, [router]);
  return <main><p className="muted">{t.loading}</p></main>;
}
