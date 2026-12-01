'use client';
// Cercle conseil (D-032) : échanges entre couples, toujours à plusieurs. Présentation et règles ;
// l'ouverture viendra après le lancement. « Ça nous intéresse » est enregistré pour prévenir le couple.
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { AppShell } from '../../lib/ui';

const KEY = 'guiggol.cercle';

export default function Cercle() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [interested, setInterested] = useState(false);
  useEffect(() => { try { setInterested(localStorage.getItem(KEY) === '1'); } catch { /* ignoré */ } }, []);
  const interest = () => {
    setInterested(true); try { localStorage.setItem(KEY, '1'); } catch { /* ignoré */ }
    void api('/cercle/interest', {}).catch(() => undefined);
  };
  const rules = [t.cercleR1, t.cercleR2, t.cercleR3, t.cercleR4, t.cercleR5, t.cercleR6];

  return (
    <AppShell>
      <header className="page-head"><h1>{t.tabCercle}</h1></header>
      <section className="card cercle-card" aria-labelledby="cercle-title">
        <div className="row"><p className="kicker">{t.cercleKicker}</p><span className="pill">{t.cercleSoon}</span></div>
        <h2 id="cercle-title" className="cercle-title">{t.cercleTitle}</h2>
        <p className="cercle-lead">{t.cercleLead}</p>
        <button type="button" className="ghost" aria-expanded={open} aria-controls="cercle-rules" onClick={() => setOpen(!open)}>{open ? t.cercleRulesHide : t.cercleRulesBtn}</button>
        {open && <ol id="cercle-rules" className="cercle-rules">{rules.map(r => <li key={r}>{r}</li>)}</ol>}
        <p className="muted">{t.cercleNote}</p>
        <button type="button" onClick={interest} disabled={interested}>{interested ? t.cercleInterested : t.cercleInterest}</button>
        {interested && <p className="ok" role="status">{t.cercleThanks}</p>}
      </section>
    </AppShell>
  );
}
