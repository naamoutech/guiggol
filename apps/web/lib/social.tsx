'use client';
// Boutons « Continuer avec Facebook / Google / Apple » (B-14c, D-020). Un bouton n'est actif que si le serveur
// annonce le fournisseur comme configuré ; sinon il reste visible mais désactivé (« Bientôt disponible »).
import { useEffect, useState } from 'react';
import { api } from './api';
import { useI18n } from './i18n';
import { useOnline } from './ui';

type Provider = 'facebook' | 'google' | 'apple';
const ORDER: Provider[] = ['facebook', 'google', 'apple'];

export function SocialButtons() {
  const { t, locale } = useI18n(); const online = useOnline();
  const [enabled, setEnabled] = useState<Provider[] | null>(null);
  useEffect(() => { api<{ providers: Provider[] }>('/auth/oauth/providers').then(r => setEnabled(r.providers), () => setEnabled([])); }, []);
  const label: Record<Provider, string> = { facebook: t.withFacebook, google: t.withGoogle, apple: t.withApple };
  const none = enabled !== null && enabled.length === 0;
  return (
    <>
      <p className="or" aria-hidden="true">{t.or}</p>
      {ORDER.map(p => {
        const on = !!enabled?.includes(p) && online;
        return on
          ? <a key={p} className={`btn soc ${p}`} href={`/api/auth/oauth/${p}/start?locale=${locale}`}>{label[p]}</a>
          : <button key={p} type="button" className={`soc ${p}`} disabled aria-describedby="soc-note">{label[p]}</button>;
      })}
      <p className="muted" id="soc-note">{!online ? t.offline : none ? `${t.socialSoon} ` : ''}{t.socialNote}</p>
    </>
  );
}
