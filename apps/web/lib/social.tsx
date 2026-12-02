'use client';
// Boutons « Continuer avec … » (B-14c, D-020) et réglages d'accès annoncés par le serveur.
// Seuls les fournisseurs configurés sur le serveur sont affichés (Google d'abord, D-040) ; WhatsApp peut être coupé.
import { useEffect, useState } from 'react';
import { api } from './api';
import { useI18n } from './i18n';
import { useOnline } from './ui';
import { isNativeApp, nativeBrowser } from './native';

type Provider = 'facebook' | 'google' | 'apple';
const ORDER: Provider[] = ['google', 'apple', 'facebook'];
export interface AuthConfig { providers: Provider[]; whatsapp: boolean }

let cached: Promise<AuthConfig> | null = null;
function loadConfig(): Promise<AuthConfig> {
  cached ??= api<{ providers: Provider[]; whatsapp?: boolean }>('/auth/oauth/providers')
    .then(r => ({ providers: r.providers, whatsapp: r.whatsapp === true }))
    .catch(e => { cached = null; throw e; });
  return cached;
}

/** null tant que la réponse n'est pas arrivée ; en cas d'échec : aucun fournisseur, e-mail seulement. */
export function useAuthConfig(): AuthConfig | null {
  const [c, setC] = useState<AuthConfig | null>(null);
  useEffect(() => { loadConfig().then(setC, () => setC({ providers: [], whatsapp: false })); }, []);
  return c;
}

/** Libellés du champ identifiant : « E-mail » seul tant que WhatsApp est désactivé. */
export function useIdentifierTexts() {
  const { t } = useI18n(); const c = useAuthConfig();
  const wa = c?.whatsapp === true;
  return {
    whatsapp: wa,
    identifier: wa ? t.identifier : t.email,
    recoverIntro: wa ? t.recoverIntro : t.recoverIntroEmail,
    newChannel: wa ? t.newChannel : t.newEmail,
    inputType: wa ? 'text' : 'email',
  } as const;
}

export function SocialButtons() {
  const { t, locale } = useI18n(); const online = useOnline();
  const c = useAuthConfig();
  const label: Record<Provider, string> = { facebook: t.withFacebook, google: t.withGoogle, apple: t.withApple };
  const shown = ORDER.filter(p => c?.providers.includes(p));
  const [native, setNative] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  if (shown.length === 0) return null;
  // Appli native (D-087) : Google & co refusent les vues web intégrées ; on ouvre le navigateur du téléphone,
  // l'appli récupère la session au retour (com.guiggol.app://auth, voir Boot).
  const openNative = async (p: Provider) => {
    setBusy(true);
    try {
      const { url } = await api<{ url: string }>('/auth/oauth/app/start', { provider: p, locale });
      await nativeBrowser()!.open({ url, presentationStyle: 'popover' });
    } catch { window.location.assign('/connexion?oauth_error=provider'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <p className="or" aria-hidden="true">{t.or}</p>
      {shown.map(p => online && native
        ? <button key={p} type="button" className={`btn soc ${p}`} disabled={busy} onClick={() => void openNative(p)}>{label[p]}</button>
        : online
        ? <a key={p} className={`btn soc ${p}`} href={`/api/auth/oauth/${p}/start?locale=${locale}`}>{label[p]}</a>
        : <button key={p} type="button" className={`soc ${p}`} disabled aria-describedby="soc-note">{label[p]}</button>)}
      <p className="muted" id="soc-note">{!online ? `${t.offline} ` : ''}{t.socialNote}</p>
    </>
  );
}
