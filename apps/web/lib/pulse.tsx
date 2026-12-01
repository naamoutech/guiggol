'use client';
// « Je pense à toi » (accueil) : un toucher envoie un geste au partenaire. Hors ligne, il est gardé sur
// l'appareil et part au retour du réseau. Le geste reçu s'affiche en haut de la carte jusqu'à « Merci ».
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useI18n } from './i18n';
import { useOnline } from './ui';

type Status = { incoming: number; incomingAt: string | null; incomingMood?: string | null; mineAt: string | null; mineSeen: boolean };
export const MOODS = [['love', '❤️'], ['miss', '🥺'], ['hug', '🤗'], ['happy', '😊'], ['proud', '🌟'], ['tired', '😴'], ['sad', '😔'], ['sorry', '🙏'], ['thanks', '💐'], ['goodnight', '🌙'], ['birthday', '🎂']] as const;
const EMOJI: Record<string, string> = { ...Object.fromEntries(MOODS), bday_thanks: '🥰' };
const QUEUE = 'guiggol.pulse';
const uuid = () => (crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export function PulseCard({ partner }: { partner: string }) {
  const { t, locale } = useI18n(); const online = useOnline();
  const [st, setSt] = useState<Status | null>(null);
  const [beat, setBeat] = useState(false);
  const [note, setNote] = useState<'sent' | 'queued' | null>(null);
  const [mood, setMood] = useState<string | null>(null);
  const [moodsOpen, setMoodsOpen] = useState(false);
  const [sentMood, setSentMood] = useState<string | null>(null);
  // « Joyeux anniversaire » reçu : la chanson se lance (si le navigateur l'autorise) ou d'un toucher.
  const song = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const bday = !!st && st.incoming > 0 && st.incomingMood === 'birthday';
  const toggleSong = () => {
    if (!song.current) { song.current = new Audio('/sounds/joyeux-anniversaire.mp3'); song.current.onended = () => { setPlaying(false); thankBirthday(); }; }
    if (playing) { song.current.pause(); setPlaying(false); thankBirthday(); } else { void song.current.play().then(() => setPlaying(true), () => setPlaying(false)); }
  };
  useEffect(() => { if (bday && !song.current) toggleSong(); }, [bday]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { song.current?.pause(); }, []);

  const load = useCallback(() => { api<Status>('/pulse').then(setSt, () => undefined); }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10000);
    return () => clearInterval(id);
  }, [load]);

  const flush = useCallback(async () => {
    let q: string | null = null; try { q = localStorage.getItem(QUEUE); } catch { /* ignoré */ }
    if (!q) return;
    let item: { id: string; mood?: string } = { id: q }; try { const j = JSON.parse(q) as { id: string; mood?: string }; if (j && j.id) item = j; } catch { /* ancien format : identifiant seul */ }
    try { await api('/pulse', { clientId: item.id, ...(item.mood ? { mood: item.mood } : {}) }); try { localStorage.removeItem(QUEUE); } catch { /* ignoré */ } setNote('sent'); load(); } catch { /* réessai plus tard */ }
  }, [load]);
  useEffect(() => { if (online) void flush(); }, [online, flush]);

  const moodLabel = (m: string) => ({ love: t.mdLove, miss: t.mdMiss, hug: t.mdHug, happy: t.mdHappy, proud: t.mdProud, tired: t.mdTired, sad: t.mdSad, sorry: t.mdSorry, thanks: t.mdThanks, goodnight: t.mdGoodnight, birthday: t.mdBirthday, bday_thanks: t.mdBdayThanks } as Record<string, string>)[m] ?? '';
  const press = () => {
    setBeat(true); window.setTimeout(() => setBeat(false), 650);
    navigator.vibrate?.(30);
    const id = uuid();
    const m = mood; const keep = JSON.stringify({ id, ...(m ? { mood: m } : {}) });
    setSentMood(m); setMood(null);
    if (!navigator.onLine) { try { localStorage.setItem(QUEUE, keep); } catch { /* ignoré */ } setNote('queued'); return; }
    api('/pulse', { clientId: id, ...(m ? { mood: m } : {}) }).then(() => { setNote('sent'); load(); }, () => { try { localStorage.setItem(QUEUE, keep); } catch { /* ignoré */ } setNote('queued'); });
  };
  const [thanked, setThanked] = useState(false);
  // Écoutée jusqu'au bout, arrêtée ou « Merci » : la carte disparaît et un merci part tout seul vers le partenaire.
  const thankBirthday = () => {
    song.current?.pause(); setPlaying(false);
    setSt(s => s ? { ...s, incoming: 0 } : s); setThanked(true);
    void api('/pulse/seen', {}).then(() => api('/pulse', { clientId: uuid(), mood: 'bday_thanks' })).then(load, () => undefined);
  };
  const thanks = () => { if (bday) { thankBirthday(); return; } song.current?.pause(); setPlaying(false); void api('/pulse/seen', {}).then(load, () => undefined); setSt(s => s ? { ...s, incoming: 0 } : s); };

  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : locale, { hour: '2-digit', minute: '2-digit' });
  const mineState = note === 'sent' && sentMood ? t.moodSent.replace('{m}', `${MOODS.find(x => x[0] === sentMood)?.[1] ?? ''} ${moodLabel(sentMood)}`) : note === 'queued' ? t.pulseQueued : st?.mineAt ? `${st.mineSeen ? t.pulseSeen : t.pulseSent} · ${time(st.mineAt)}` : note === 'sent' ? t.pulseSent : null;

  return (
    <section className="card pulse-card" aria-labelledby="pulse-title">
      {bday && (
        <div className="bday" role="status">
          <span className="bday-cake" aria-hidden="true">🎂</span>
          <p className="bday-title">{t.mdBirthday} !</p>
          <p>{t.bdayFrom.replace('{n}', partner)}</p>
          <div className="row"><button type="button" onClick={toggleSong}>{playing ? `⏸ ${t.bdayStop}` : `▶ ${t.bdayPlay}`}</button><button type="button" className="ghost" onClick={thanks}>{t.pulseOk}</button></div>
        </div>
      )}
      {thanked && <p className="ok small center" role="status">{t.bdayThanked.replace('{n}', partner)}</p>}
      {!bday && st && st.incoming > 0 && st.incomingAt && (
        <div className="pulse-in" role="status">
          {st.incomingMood === 'bday_thanks'
            ? <><span aria-hidden="true">🥰</span> <strong>{partner}</strong> : <span className="pulse-mood">{moodLabel('bday_thanks')}</span></>
            : <><span aria-hidden="true">💛</span> <strong>{t.pulseFrom.replace('{n}', partner)}</strong>{st.incomingMood && <span className="pulse-mood"> · {EMOJI[st.incomingMood]} {moodLabel(st.incomingMood)}</span>}</>} <small>{time(st.incomingAt)}</small>
          <button type="button" className="ghost" onClick={thanks}>{t.pulseOk}</button>
        </div>
      )}
      <p className="kicker">{t.pulseKicker}</p>
      <h2 id="pulse-title" className="pulse-title">{t.hook}</h2>
      <button type="button" className="mood-toggle" aria-expanded={moodsOpen} onClick={() => setMoodsOpen(!moodsOpen)}>
        {mood ? <><span aria-hidden="true">{EMOJI[mood]}</span> {moodLabel(mood)}</> : <><span aria-hidden="true">😊</span> {t.moodAdd}</>}
        <span className="mood-caret" aria-hidden="true">{moodsOpen ? '▴' : '▾'}</span>
      </button>
      {moodsOpen && <div className="mood-row" role="radiogroup" aria-label={t.moodHint}>{MOODS.map(([k, e]) => <button key={k} type="button" role="radio" aria-checked={mood === k} className={`mood-chip${mood === k ? ' on' : ''}`} onClick={() => { setMood(mood === k ? null : k); setMoodsOpen(false); }}><span aria-hidden="true">{e}</span> {moodLabel(k)}</button>)}</div>}
      <button type="button" className={`pulse-btn${beat ? ' beat' : ''}`} onClick={() => press()} aria-label={mood ? `${t.pulseBtn} · ${moodLabel(mood)}` : t.pulseBtn}>
        <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.2 0 3.6 1.2 5.3 3.2 1.7-2 3.1-3.2 5.3-3.2 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" fill="currentColor" /></svg>
      </button>
      <p className="pulse-label">{t.pulseBtn}{mood ? ` · ${MOODS.find(x => x[0] === mood)?.[1]} ${moodLabel(mood)}` : ''}</p>
      <p className="muted pulse-hint">{mineState ?? t.pulseHint}</p>
    </section>
  );
}
