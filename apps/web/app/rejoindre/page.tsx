'use client';
// Lien d'invitation : https://app.guiggol.com/rejoindre#<jeton>. Le jeton est dans le fragment :
// il n'est jamais envoyé au serveur web ni écrit dans ses journaux ; seule l'API le reçoit, une fois.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, flow } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Header, ErrorText, PublicPage } from '../../lib/ui';

export default function Join() {
  const { t } = useI18n(); const router = useRouter();
  const [state, setState] = useState<'joining' | 'needs_account' | 'error'>('joining'); const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    if (/^[A-Za-z0-9_-]{32,64}$/.test(fromHash)) { flow.set('invite', fromHash); history.replaceState(null, '', '/rejoindre'); }
    const token = flow.get('invite');
    if (!token) { router.replace('/'); return; }
    api('/me').then(
      () => api('/couple/join', { token }).then(() => { flow.del('invite'); router.replace('/accueil'); },
        (x: unknown) => { flow.del('invite'); setError(x instanceof ApiError ? x.code : 'default'); setState('error'); }),
      () => setState('needs_account'),
    );
  }, [router]);

  return (
    <PublicPage>
      <Header />
      {state === 'joining' && <p className="muted">{t.joining}</p>}
      {state === 'needs_account' && <section className="card">
        <p>{t.joinNeedsAccount}</p>
        <Link className="btn" href="/inscription?nouveau=1">{t.noAccount}</Link>
        <Link className="btn ghost" href="/connexion">{t.login}</Link>
      </section>}
      {state === 'error' && <section className="card"><ErrorText code={error} /><Link className="btn ghost" href="/accueil">{t.back}</Link></section>}
    </PublicPage>
  );
}
