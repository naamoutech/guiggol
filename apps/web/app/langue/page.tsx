'use client';
// Premier lancement : choix de la langue obligatoire, avant l'inscription ou la connexion (D-029).
// C'est le seul endroit où l'on change de langue ; il n'y a pas de sélecteur dans l'appli connectée.
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useI18n, type Locale } from '../../lib/i18n';
import { web } from '../../lib/texts';
import { Mark, PublicPage } from '../../lib/ui';

function Choose() {
  const { locale, chosen, setLocale, t } = useI18n(); const router = useRouter(); const q = useSearchParams();
  const next = q.get('next');
  const target = next && /^\/[a-z-]*$/.test(next) && next !== '/langue' ? next : '/';
  const pick = (l: Locale) => { setLocale(l); router.replace(target); };
  return (
    <PublicPage>
      <header className="pub-head"><Mark /><p className="brand">GUIGGOL</p></header>
      {/* Titre dans les trois langues : la personne n'a pas encore choisi. */}
      <h1 lang="fr">{web.fr.chooseLanguage}</h1>
      <p className="muted"><span lang="en">{web.en.chooseLanguage}</span> · <span lang="zh-Hans">{web.zh.chooseLanguage}</span></p>
      <div className="langs-big" role="group" aria-label="Langue / Language / 语言">
        {(['fr', 'en', 'zh'] as Locale[]).map(l => (
          <button key={l} type="button" lang={l === 'zh' ? 'zh-Hans' : l} aria-pressed={!!chosen && locale === l} onClick={() => pick(l)}>
            {web[l].langName}<span aria-hidden="true">›</span>
          </button>
        ))}
      </div>
      {chosen && <p className="muted">{t.langFixed}</p>}
    </PublicPage>
  );
}
export default function Langue() { return <Suspense><Choose /></Suspense>; }
