'use client';
// Souvenirs (D-061) : cartes souvenir sans photo. « Nouvelle carte » → choix parmi 50 modèles → message →
// envoi au partenaire (notification). La collection montre les cartes des deux ; on supprime seulement les siennes.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { AppShell, ErrorText } from '../../lib/ui';
import { CARD_COUNT, PostCard, styleLabel } from '../../lib/postcards';

type Card = { id: string; template: number; message: string; at: string; mine: boolean; from: string; unseen: boolean };
const uuid = () => (crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export default function Souvenirs() {
  const { t, locale } = useI18n();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [step, setStep] = useState<null | 'choose' | 'write'>(null);
  const [tpl, setTpl] = useState(1);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPhotos, setHasPhotos] = useState(false);
  const err = (x: unknown) => setError(x instanceof ApiError ? x.code : 'default');
  const load = useCallback(() => { api<Card[]>('/cards').then(setCards, err); }, []);
  useEffect(() => { load(); api<{ items?: unknown[] }>('/memories').then(l => setHasPhotos((l.items?.length ?? 0) > 0), () => undefined); }, [load]);
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
  const send = async () => {
    setBusy(true); setError(null);
    try { await api('/cards', { clientId: uuid(), template: tpl, message: msg.trim() }); setStep(null); setMsg(''); load(); }
    catch (x) { err(x); } finally { setBusy(false); }
  };
  const del = (id: string) => { if (window.confirm(t.cardsDeleteConfirm)) api(`/cards/${id}/delete`, {}).then(load, err); };

  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/accueil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.mySouvenirs}</h1></header>
      <button type="button" className="new-request-btn" onClick={() => { setStep('choose'); setError(null); }}>💌 {t.cardsNew}</button>
      <p className="muted small center">{t.cardsHint}</p>
      {cards && cards.length === 0 && <p className="card soft center">{t.cardsNone}</p>}
      <div className="card-list">
        {cards?.map(c => (
          <figure key={c.id} className="card-item">
            {c.unseen && <span className="badge ok-badge new-badge">{t.cardsNewBadge}</span>}
            <PostCard n={c.template} message={c.message} from={c.from} date={day(c.at)} />
            <figcaption className="row"><small className="muted">{c.mine ? t.dailyYou : t.cardsFrom.replace('{name}', c.from)} · {day(c.at)}</small>
              {c.mine && <button type="button" className="link danger-link" onClick={() => del(c.id)}>{t.delete}</button>}</figcaption>
          </figure>
        ))}
      </div>
      {hasPhotos && <Link href="/souvenirs/photos" className="link center">{t.cardsPhotos} ›</Link>}
      <ErrorText code={error} />

      {step && <div className="sheet-backdrop" onClick={() => setStep(null)}>
        <div className="card sheet clear-sheet cards-sheet" role="dialog" aria-modal="true" aria-labelledby="cards-title" onClick={e => e.stopPropagation()}>
          <h2 id="cards-title">{step === 'choose' ? t.cardsChoose : t.cardsWrite}</h2>
          {step === 'choose' ? (
            <div className="tpl-grid" role="radiogroup" aria-label={t.cardsChoose}>
              {Array.from({ length: CARD_COUNT }, (_, i) => i + 1).map(n => (
                <button key={n} type="button" role="radio" aria-checked={tpl === n} className={`tpl${tpl === n ? ' on' : ''}`} onClick={() => { setTpl(n); setStep('write'); }} aria-label={`${styleLabel(t, n)} ${n}`}>
                  <PostCard n={n} small /><small>{styleLabel(t, n)}</small>
                </button>
              ))}
            </div>
          ) : (
            <>
              <PostCard n={tpl} message={msg || t.cardsPlaceholder} date={day(new Date().toISOString())} />
              <textarea value={msg} onChange={e => setMsg(e.target.value)} placeholder={t.cardsPlaceholder} aria-label={t.cardsWrite} maxLength={300} rows={3} autoFocus />
              <small className="muted">{msg.length}/300</small>
              <ErrorText code={error} />
              <div className="row"><button type="button" className="link" onClick={() => setStep('choose')}>‹ {t.cardsBack}</button><button type="button" disabled={busy || !msg.trim()} onClick={() => void send()}>{t.cardsSend}</button></div>
            </>
          )}
        </div>
      </div>}
    </AppShell>
  );
}
