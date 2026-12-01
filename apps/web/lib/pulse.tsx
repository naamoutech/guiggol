'use client';
// « Je pense à toi » (accueil) : un toucher envoie un geste au partenaire. Hors ligne, il est gardé sur
// l'appareil et part au retour du réseau. Le geste reçu s'affiche en haut de la carte jusqu'à « Merci ».
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useI18n } from './i18n';
import { useOnline } from './ui';

type Status = { incoming: number; incomingAt: string | null; incomingMood?: string | null; mineAt: string | null; mineSeen: boolean };
export const MOODS = [['love', '❤️'], ['miss', '🥺'], ['hug', '🤗'], ['happy', '😊'], ['proud', '🌟'], ['tired', '😴'], ['sad', '😔'], ['sorry', '🙏']] as const;
const QUEUE = 'guiggol.pulse';
const uuid = () => (crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export function PulseCard({ partner }: { partner: string }) {
  const { t, locale } = useI18n(); const online = useOnline();
  const [st, setSt] = useState<Status | null>(null);
  const [beat, setBeat] = useState(false);
  const [note, setNote] = useState<'sent' | 'queued' | null>(null);

  const load = useCallback(() => { api<Status>('/pulse').then(setSt, () => undefined); }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10000);
    return () => clearInterval(id);
  }, [load]);

  const flush = useCallback(async () => {
    let q: string | null = null; try { q = localStorage.getItem(QUEUE); } catch { /* ignoré */ }
    if (!q) return;
    try { await api('/pulse', { clientId: q }); try { localStorage.removeItem(QUEUE); } catch { /* ignoré */ } setNote('sent'); load(); } catch { /* réessai plus tard */ }
  }, [load]);
  useEffect(() => { if (online) void flush(); }, [online, flush]);

  const moodLabel = (m: string) => ({ love: t.mdLove, miss: t.mdMiss, hug: t.mdHug, happy: t.mdHappy, proud: t.mdProud, tired: t.mdTired, sad: t.mdSad, sorry: t.mdSorry } as Record<string, string>)[m] ?? '';
  const press = (mood?: string) => {
    setBeat(true); window.setTimeout(() => setBeat(false), 650);
    navigator.vibrate?.(30);
    const id = uuid();
    if (!navigator.onLine) { try { localStorage.setItem(QUEUE, id); } catch { /* ignoré */ } setNote('queued'); return; }
    api('/pulse', { clientId: id, ...(mood ? { mood } : {}) }).then(() => { setNote('sent'); load(); }, () => { try { localStorage.setItem(QUEUE, id); } catch { /* ignoré */ } setNote('queued'); });
  };
  const thanks = () => { void api('/pulse/seen', {}).then(load, () => undefined); setSt(s => s ? { ...s, incoming: 0 } : s); };

  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : locale, { hour: '2-digit', minute: '2-digit' });
  const mineState = note === 'queued' ? t.pulseQueued : st?.mineAt ? `${st.mineSeen ? t.pulseSeen : t.pulseSent} · ${time(st.mineAt)}` : note === 'sent' ? t.pulseSent : null;

  return (
    <section className="card pulse-card" aria-labelledby="pulse-title">
      {st && st.incoming > 0 && st.incomingAt && (
        <div className="pulse-in" role="status">
          <span aria-hidden="true">💛</span> <strong>{t.pulseFrom.replace('{n}', partner)}</strong>{st.incomingMood && <span className="pulse-mood"> · {MOODS.find(m => m[0] === st.incomingMood)?.[1]} {moodLabel(st.incomingMood)}</span>} <small>{time(st.incomingAt)}</small>
          <button type="button" className="ghost" onClick={thanks}>{t.pulseOk}</button>
        </div>
      )}
      <p className="kicker">{t.pulseKicker}</p>
      <h2 id="pulse-title" className="pulse-title">{t.hook}</h2>
      <button type="button" className={`pulse-btn${beat ? ' beat' : ''}`} onClick={() => press()} aria-label={t.pulseBtn}>
        <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.2 0 3.6 1.2 5.3 3.2 1.7-2 3.1-3.2 5.3-3.2 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" fill="currentColor" /></svg>
      </button>
      <p className="pulse-label">{t.pulseBtn}</p>
      <p className="muted pulse-hint">{mineState ?? t.pulseHint}</p>
      <p className="muted small">{t.moodHint}</p>
      <div className="mood-row">{MOODS.map(([k, e]) => <button key={k} type="button" className="mood-chip" onClick={() => press(k)}><span aria-hidden="true">{e}</span> {moodLabel(k)}</button>)}</div>
    </section>
  );
}
