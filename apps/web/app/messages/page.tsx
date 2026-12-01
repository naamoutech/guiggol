'use client';
// Messagerie du couple (Phase 3). Les messages tapés partent tout de suite ; sans réseau, ils attendent sur
// l'appareil et repartent seuls au retour du réseau, sans doublon (identifiant choisi par l'appareil).
// Nouveaux messages : vérification toutes les 3 secondes quand l'écran est visible.
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText, useOnline } from '../../lib/ui';
import { VoicePlayer, useRecorder, sendVoice, canRecord, fmt, EMOJIS } from '../../lib/voice';

type Msg = { id: string; seq: number; mine: boolean; kind?: 'text' | 'voice'; body: string; at: string; voice?: { durationMs: number; ready: boolean } };
type Feed = { hasPartner: boolean; messages: Msg[]; hasMore: boolean; partnerReadUpTo: number };
type Out = { clientId: string; body: string; state: 'sending' | 'failed' };
const OUTBOX = 'guiggol.outbox';
const loadOutbox = (): Out[] => { try { return (JSON.parse(localStorage.getItem(OUTBOX) ?? '[]') as Out[]).map(o => ({ ...o, state: 'failed' as const })); } catch { return []; } };
const saveOutbox = (o: Out[]) => { try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch { /* stockage indisponible */ } };
const uuid = () => (crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export default function Messages() {
  const { t, locale } = useI18n(); const online = useOnline();
  const { me } = useMe();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [readUpTo, setReadUpTo] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'no_couple' | 'no_partner'>('loading');
  const [outbox, setOutbox] = useState<Out[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const [micHelp, setMicHelp] = useState(false);
  useEffect(() => { setMicOk(canRecord()); }, []);
  const last = useRef(0); const lastRead = useRef(0);
  const endRef = useRef<HTMLDivElement>(null); const box = useRef<HTMLTextAreaElement>(null); const scroller = useRef<HTMLDivElement>(null);

  const toBottom = (smooth = true) => requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' }));

  const markRead = useCallback((list: Msg[]) => {
    const theirs = list.filter(m => !m.mine).map(m => m.seq);
    const top = theirs.length ? Math.max(...theirs) : 0;
    if (top > lastRead.current && document.visibilityState === 'visible') { lastRead.current = top; void api('/messages/read', { upto: top }).catch(() => undefined); }
  }, []);

  const merge = useCallback((incoming: Msg[]) => {
    if (!incoming.length) return;
    setMsgs(prev => { const seen = new Set(prev.map(m => m.id)); const add = incoming.filter(m => !seen.has(m.id)); return add.length ? [...prev, ...add].sort((a, b) => a.seq - b.seq) : prev; });
    last.current = Math.max(last.current, ...incoming.map(m => m.seq));
  }, []);

  // Premier chargement : les 50 derniers messages.
  useEffect(() => {
    setOutbox(loadOutbox());
    api<Feed>('/messages/feed', {}).then(f => {
      setState(f.hasPartner ? 'ready' : 'no_partner');
      setMsgs(f.messages); setHasMore(f.hasMore); setReadUpTo(f.partnerReadUpTo);
      last.current = f.messages.length ? f.messages[f.messages.length - 1]!.seq : 0;
      markRead(f.messages); toBottom(false);
    }, x => { if (x instanceof ApiError && x.code === 'no_couple') setState('no_couple'); else { setState('ready'); setError(x instanceof ApiError ? x.code : 'default'); } });
  }, [markRead]);

  // Nouveaux messages, toutes les 3 secondes quand l'écran est visible.
  useEffect(() => {
    if (state !== 'ready') return;
    const tick = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      try {
        const f = await api<Feed>('/messages/feed', { after: last.current });
        setReadUpTo(f.partnerReadUpTo);
        if (f.messages.length) { const sc = scroller.current; const nearBottom = !sc || sc.scrollTop + sc.clientHeight > sc.scrollHeight - 200; merge(f.messages); markRead(f.messages); if (nearBottom) toBottom(); }
      } catch { /* réessai au prochain tour */ }
    };
    const id = setInterval(() => void tick(), 3000);
    const vis = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [state, merge, markRead]);

  const deliver = useCallback(async (o: Out) => {
    setOutbox(prev => { const n = prev.map(x => x.clientId === o.clientId ? { ...x, state: 'sending' as const } : x); saveOutbox(n); return n; });
    try {
      const m = await api<Msg>('/messages', { clientId: o.clientId, body: o.body });
      merge([m]);
      setOutbox(prev => { const n = prev.filter(x => x.clientId !== o.clientId); saveOutbox(n); return n; });
      toBottom();
    } catch (x) {
      setOutbox(prev => { const n = prev.map(y => y.clientId === o.clientId ? { ...y, state: 'failed' as const } : y); saveOutbox(n); return n; });
      if (x instanceof ApiError && x.code !== 'network') setError(x.code);
    }
  }, [merge]);

  // Retour du réseau : les messages en attente repartent seuls.
  useEffect(() => { if (online && state === 'ready') for (const o of outbox) if (o.state === 'failed') void deliver(o); }, [online, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const recorder = useRecorder((blob, mime, durationMs) => {
    setVoiceBusy(true); setError(null);
    sendVoice<Msg>(uuid(), blob, mime, durationMs).then(m => { merge([m]); toBottom(); }, x => setError(x instanceof ApiError ? x.code : 'voice_failed')).finally(() => setVoiceBusy(false));
  });
  const startRec = () => { setEmojiOpen(false); if (!navigator.onLine) { setError('network'); return; } setMicHelp(false);
    recorder.start().catch((x: unknown) => { const n = (x as { name?: string })?.name; if (n === 'NotFoundError' || n === 'OverconstrainedError') setError('mic_missing'); else setMicHelp(true); }); };
  const addEmoji = (e: string) => {
    const b = box.current; const start = b?.selectionStart ?? text.length; const end = b?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + e + text.slice(end); setText(next);
    requestAnimationFrame(() => { if (b) { b.focus(); b.selectionStart = b.selectionEnd = start + e.length; } });
  };

  const send = (e?: FormEvent) => {
    e?.preventDefault(); setError(null);
    const body = text.trim(); if (!body) return;
    const o: Out = { clientId: uuid(), body, state: 'sending' };
    setOutbox(prev => { const n = [...prev, o]; saveOutbox(n); return n; });
    setText(''); box.current?.focus(); toBottom();
    if (navigator.onLine) void deliver(o);
    else setOutbox(prev => { const n = prev.map(x => x.clientId === o.clientId ? { ...x, state: 'failed' as const } : x); saveOutbox(n); return n; });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } };

  const older = async () => {
    if (!msgs.length) return;
    try { const f = await api<Feed>('/messages/feed', { before: msgs[0]!.seq }); setHasMore(f.hasMore); setMsgs(prev => [...f.messages, ...prev]); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };

  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
  const partner = me?.couple?.partner?.displayName;

  // Taille du champ de saisie : grandit avec le texte, jusqu'à 6 lignes.
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = `${Math.min(b.scrollHeight, 160)}px`; } }, [text]);

  const initial = (partner ?? '?').trim().charAt(0).toUpperCase();
  const Ticks = ({ read }: { read: boolean }) => (
    <svg className={`ticks${read ? ' read' : ''}`} viewBox="0 0 18 12" width="17" height="11" aria-label={read ? t.msgRead : t.msgSent}>
      <path d="M1 6.5 4.5 10 11 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {read && <path d="M7 9.2 7.8 10 14.3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );

  return (
    <AppShell variant="chat">
      <header className="chat-head">
        <Link href="/accueil" className="chat-back" aria-label={t.tabHome}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </Link>
        <span className="chat-avatar" aria-hidden="true">{initial}</span>
        <span className="chat-who"><strong>{partner ?? t.chatTitle}</strong><small>{t.chatSubtitle}</small></span>
      </header>

      <div className="chat-scroll" ref={scroller}>
        {state === 'loading' && <p className="chat-chip">{t.loading}</p>}
        {state === 'no_couple' && <section className="card soft chat-info"><p>{t.chatNoCouple}</p><Link className="btn" href="/accueil">{t.tabHome}</Link></section>}
        {state === 'no_partner' && <section className="card soft chat-info"><p>{t.chatNeedPartner}</p><Link className="btn" href="/accueil">{t.tabHome}</Link></section>}
        {state === 'ready' && <div className="chat" role="log" aria-live="polite" aria-label={t.chatTitle}>
          {hasMore && <button type="button" className="chat-chip older" onClick={() => void older()}>{t.loadOlder}</button>}
          {msgs.length === 0 && outbox.length === 0 && <p className="chat-chip">{t.chatEmpty}</p>}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || day(prev.at) !== day(m.at);
            const first = newDay || !prev || prev.mine !== m.mine;
            return (
              <div key={m.id} className="chat-item">
                {newDay && <p className="chat-chip">{day(m.at)}</p>}
                <div className={`bubble ${m.mine ? 'mine' : 'theirs'}${first ? ' tail' : ''}`}>
                  {m.kind === 'voice' && m.voice ? <VoicePlayer id={m.id} durationMs={m.voice.durationMs} /> : <span className="bubble-text">{m.body}</span>}
                  <span className="bubble-meta">{time(m.at)}{m.mine && <Ticks read={m.seq <= readUpTo} />}</span>
                </div>
              </div>
            );
          })}
          {outbox.map(o => (
            <div key={o.clientId} className="chat-item">
              <button type="button" className={`bubble mine pending ${o.state}`} disabled={o.state === 'sending'} onClick={() => void deliver(o)}>
                <span className="bubble-text">{o.body}</span>
                <span className="bubble-meta">{o.state === 'sending' ? <svg className="ticks" viewBox="0 0 12 12" width="12" height="12" aria-label={t.msgSending}><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6 3.5V6l1.8 1.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg> : t.msgFailed}</span>
              </button>
            </div>
          ))}
          <div ref={endRef} />
        </div>}
      </div>

      {state === 'ready' && <div className="chat-foot">
        {!online && <p className="chat-chip warn">{t.chatOffline}</p>}
        <ErrorText code={error} />
        {micHelp && <div className="mic-help card" role="alert">
          <p className="row"><strong>🎙️ {t.micTitle}</strong><button type="button" className="link" onClick={() => setMicHelp(false)} aria-label={t.cancel}>✕</button></p>
          <p className="muted small">{t.micWhy}</p>
          <ol className="small">
            <li>{t.micStep1}</li>
            <li>{t.micStep2}</li>
            <li>{t.micStep3}</li>
          </ol>
          <p className="muted small">{t.micApp}</p>
          <button type="button" onClick={startRec}>{t.micRetry}</button>
        </div>}
        {emojiOpen && <div className="emoji-panel" role="listbox" aria-label={t.emojis}>
          {EMOJIS.map(e => <button key={e} type="button" className="emoji" onClick={() => addEmoji(e)} aria-label={e}>{e}</button>)}
        </div>}
        {recorder.recording ? (
          <div className="composer recording">
            <button type="button" className="rec-cancel" onClick={recorder.cancel} aria-label={t.voiceCancel}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
            </button>
            <span className="rec-pill" role="status"><span className="rec-dot" aria-hidden="true" /> {t.voiceRecording} {fmt(recorder.elapsed)}</span>
            <button type="button" className="send-btn" onClick={recorder.stop} aria-label={t.voiceSend}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor" /></svg>
            </button>
          </div>
        ) : (
          <form className="composer" onSubmit={send}>
            <span className="composer-pill">
              <button type="button" className="emoji-toggle" onClick={() => setEmojiOpen(!emojiOpen)} aria-expanded={emojiOpen} aria-label={t.emojis}>
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8.5 14c.9 1.4 2.1 2 3.5 2s2.6-.6 3.5-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="9" cy="10" r="1.2" fill="currentColor" /><circle cx="15" cy="10" r="1.2" fill="currentColor" /></svg>
              </button>
              <textarea ref={box} value={text} onChange={e => setText(e.target.value)} onKeyDown={onKey} onFocus={() => setEmojiOpen(false)} placeholder={voiceBusy ? t.voiceSending : t.typeMsg} aria-label={t.typeMsg} rows={1} maxLength={4000} enterKeyHint="send" />
            </span>
            {text.trim() || !micOk
              ? <button type="submit" className="send-btn" disabled={!text.trim()} aria-label={t.sendMsg}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor" /></svg></button>
              : <button type="button" className="send-btn" onClick={startRec} disabled={voiceBusy} aria-label={t.voiceRecord}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>}
          </form>
        )}
      </div>}
    </AppShell>
  );
}
