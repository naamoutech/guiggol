'use client';
// Après une connexion Facebook, Google ou Apple : reprend une invitation en attente, sinon l'accueil.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { flow } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { PublicPage } from '../../lib/ui';

export default function Suite() {
  const router = useRouter(); const { t } = useI18n();
  useEffect(() => { router.replace(flow.get('invite') ? '/rejoindre' : '/accueil'); }, [router]);
  return <PublicPage><p className="muted">{t.loading}</p></PublicPage>;
}
