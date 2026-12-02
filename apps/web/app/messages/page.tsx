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
import { Avatar } from '../../lib/avatar';
import { VoicePlayer, useRecorder, sendVoice, canRecord, fmt, EMOJIS } from '../../lib/voice';

type Msg = { id: string; seq: number; mine: boolean; kind?: 'text' | 'voice'; body: string; at: string; voice?: { durationMs: number; ready: boolean } };
type Feed = { hasPartner: boolean; messages: Msg[]; hasMore: boolean; partnerReadUpTo: number; deleted?: string[]; cleared?: { at: string; by: string } | null; deleteRequests?: { id: string; mine: boolean; forMe: boolean; name: string; scope: string; count: number }[]; deleteEvents?: { id: string; count: number; name: string; at: string }[] };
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
  const [sel, setSel] = useState<Set<string> | null>(null); // mode sélection (plusieurs messages, des deux côtés)
  const [menu, setMenu] = useState(false);
  const [clearing, setClearing] = useState<null | { scope: 'day' | 'week' | 'all'; partner: boolean }>(null);
  const [delNote, setDelNote] = useState<string | null>(null);
  const [delEvents, setDelEvents] = useState<{ id: string; count: number; name: string; at: string }[]>([]);
  const [ack, setAck] = useState<null | { id: string; count: number; name: string; step: 'ask' | 'explain'; text: string }>(null);
  const [delReqs, setDelReqs] = useState<{ id: string; mine: boolean; forMe: boolean; name: string; scope: string; count: number }[]>([]);
  const [cleared, setCleared] = useState<{ at: string; by: string } | null>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(false);
  useEffect(() => { try { setHint(localStorage.getItem('guiggol.delHint') !== '1'); } catch { /* ignoré */ } }, []);
  useEffect(() => { setMicOk(canRecord()); }, []);
  const last = useRef(0); const lastRead = useRef(0);
  const endRef = useRef<HTMLDivElement>(null); const box = useRef<HTMLTextAreaElement>(null); const scroller = useRef<HTMLDivElement>(null);

  const toBottom = (smooth = true) => requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' }));

  const markRead = useCallback((list: Msg[]) => {
    const theirs = list.filter(m => !m.mine).map(m => m.seq);
    const top = theirs.length ? Math.max(...theirs) : 0;
    if (top > lastRead.current && document.visibilityState === 'visible') { lastRead.current = top; void api('/messages/read', { upto: top }).catch(() => undefined); }
  }, []);

  const applyMeta = useCallback((f: Feed) => {
    if (f.deleted?.length) { const gone = new Set(f.deleted); setMsgs(prev => prev.some(m => gone.has(m.id)) ? prev.filter(m => !gone.has(m.id)) : prev); }
    setCleared(f.cleared ?? null);
    setDelReqs(f.deleteRequests ?? []);
    setDelEvents(f.deleteEvents ?? []);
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
      setMsgs(f.messages); setHasMore(f.hasMore); setReadUpTo(f.partnerReadUpTo); applyMeta(f);
      last.current = f.messages.length ? f.messages[f.messages.length - 1]!.seq : 0;
      markRead(f.messages); toBottom(false);
    }, x => { if (x instanceof ApiError && x.code === 'no_couple') setState('no_couple'); else { setState('ready'); setError(x instanceof ApiError ? x.code : 'default'); } });
  }, [markRead, applyMeta]);

  // Nouveaux messages, toutes les 3 secondes quand l'écran est visible.
  useEffect(() => {
    if (state !== 'ready') return;
    const tick = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      try {
        const f = await api<Feed>('/messages/feed', { after: last.current });
        setReadUpTo(f.partnerReadUpTo); applyMeta(f);
        if (f.messages.length) { const sc = scroller.current; const nearBottom = !sc || sc.scrollTop + sc.clientHeight > sc.scrollHeight - 200; merge(f.messages); markRead(f.messages); if (nearBottom) toBottom(); }
      } catch { /* réessai au prochain tour */ }
    };
    const id = setInterval(() => void tick(), 3000);
    const vis = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [state, merge, markRead, applyMeta]);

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

  // Supprimer un de ses messages (appui long ou clic droit), pour les deux.
  // Sélection : appui long (ou clic droit) sur une bulle ouvre le mode sélection ; ensuite un toucher ajoute ou retire.
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n.size ? n : null; });
  const holdStart = (m: Msg) => { press.current = setTimeout(() => { setSel(prev => new Set([...(prev ?? []), m.id])); navigator.vibrate?.(20); }, 450); };
  const holdEnd = () => { if (press.current) { clearTimeout(press.current); press.current = null; } };
  const doneDeleting = (r: { removed: number; requested: number }) => {
    setDelNote(r.requested ? t.delRequested.replace('{n}', String(r.requested)).replace('{name}', partner ?? '') : t.delDone.replace('{n}', String(r.removed)));
    setTimeout(() => setDelNote(null), 4000); setHint(false); try { localStorage.setItem('guiggol.delHint', '1'); } catch { /* ignoré */ }
  };
  const removeSelected = async () => {
    if (!sel) return; const ids = [...sel]; const partnerOnes = msgs.filter(m => sel.has(m.id) && !m.mine).length;
    if (partnerOnes && !window.confirm(t.delConfirmPartner.replace('{n}', String(partnerOnes)).replace('{name}', partner ?? ''))) return;
    setSel(null);
    try { const r = await api<{ removed: number; requested: number }>('/messages/delete', { scope: 'ids', ids, partner: partnerOnes > 0 });
      setMsgs(prev => prev.filter(m => !(ids.includes(m.id) && m.mine))); doneDeleting(r);
      applyMeta(await api<Feed>('/messages/feed', { after: last.current })); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };
  // Avis « … a supprimé des messages » : Ok → l'avis disparaît ; Non → l'avis disparaît et une explication respectueuse part.
  const answerAck = async (ok: boolean) => {
    if (!ack) return; const a = ack;
    if (!ok && a.step === 'ask') { setAck({ ...a, step: 'explain', text: t.ackExplainText.replace('{name}', a.name) }); return; }
    setAck(null); setDelEvents(prev => prev.filter(e => e.id !== a.id));
    try {
      await api(`/messages/delete-events/${a.id}`, { ok });
      if (!ok && a.text.trim()) { const m = await api<Msg>('/messages', { clientId: uuid(), body: a.text.trim() }); merge([m]); toBottom(); }
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };
  const decide = async (id: string, accept: boolean) => {
    try { await api(`/messages/delete-requests/${id}`, { accept }); applyMeta(await api<Feed>('/messages/feed', { after: last.current })); }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };
  // Archive : un fichier texte de la conversation, gardé sur l'appareil.
  const archive = async () => {
    setMenu(false);
    try {
      const a = await api<{ exportedAt: string; messages: { at: string; from: string; text: string | null; voiceSeconds: number | null }[] }>('/messages/archive');
      const lines = a.messages.map(m => `[${new Date(m.at).toLocaleString(lang)}] ${m.from} : ${m.text ?? `🎙️ ${t.voiceLabel} (${m.voiceSeconds ?? 0} s)`}`);
      const url = URL.createObjectURL(new Blob([`GUIGGOL · ${t.chatTitle} · ${new Date(a.exportedAt).toLocaleString(lang)}\n\n${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
      const el = document.createElement('a'); el.href = url; el.download = `guiggol-messages-${a.exportedAt.slice(0, 10)}.txt`; el.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };
  // Supprimer par période : aujourd'hui, cette semaine ou tout ; avec ou sans les messages du partenaire (son accord).
  const clearHistory = async () => {
    if (!clearing) return;
    const start = new Date(); start.setHours(0, 0, 0, 0); if (clearing.scope === 'week') start.setDate(start.getDate() - 6);
    try {
      const r = await api<{ removed: number; requested: number }>('/messages/delete', { scope: clearing.scope, ...(clearing.scope !== 'all' ? { since: start.toISOString() } : {}), partner: clearing.partner });
      const limit = clearing.scope === 'all' ? -Infinity : start.getTime();
      setMsgs(prev => prev.filter(m => !m.mine || new Date(m.at).getTime() < limit)); setClearing(null); doneDeleting(r);
      applyMeta(await api<Feed>('/messages/feed', { after: last.current }));
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  };

  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
  const partner = me?.couple?.partner?.displayName;

  // Taille du champ de saisie : grandit avec le texte, jusqu'à 6 lignes.
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = `${Math.min(b.scrollHeight, 160)}px`; } }, [text]);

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
        <Avatar avatar={me?.couple?.partner?.avatar} gender={me?.couple?.partner?.gender} size={42} />
        <span className="chat-who"><strong>{partner ?? t.chatTitle}</strong><small>{t.chatSubtitle}</small></span>
        {state === 'ready' && <button type="button" className="chat-menu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={t.chatOptions}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="5" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="19" r="2" fill="currentColor" /></svg>
        </button>}
        {menu && <div className="chat-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => void archive()}>📥 {t.chatArchive}</button>
          <button type="button" role="menuitem" className="danger-link" onClick={() => { setMenu(false); setClearing({ scope: 'day', partner: false }); }}>🗑️ {t.delTitle}</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setSel(new Set()); }}>☑️ {t.delChoose}</button>
        </div>}
        {sel && <div className="chat-select" role="toolbar">
          <button type="button" className="link" onClick={() => setSel(null)} aria-label={t.cancel}>✕</button>
          <span>{t.delSelected.replace('{n}', String(sel.size))}</span>
          <button type="button" className="danger-btn" disabled={!sel.size} onClick={() => void removeSelected()}>🗑️ {t.delete}</button>
        </div>}
      </header>
      {clearing && <div className="sheet-backdrop" onClick={() => setClearing(null)}>
        <div className="card sheet clear-sheet" role="dialog" aria-modal="true" aria-labelledby="clear-title" onClick={e => e.stopPropagation()}>
          <h2 id="clear-title">{t.delTitle}</h2>
          <div className="theme-chips">{([['day', t.delDay], ['week', t.delWeek], ['all', t.delAll]] as const).map(([k, l]) =>
            <button key={k} type="button" className={`chip${clearing.scope === k ? ' on' : ''}`} aria-pressed={clearing.scope === k} onClick={() => setClearing({ ...clearing, scope: k })}>{l}</button>)}
            <button type="button" className="chip" onClick={() => { setClearing(null); setSel(new Set()); }}>☑️ {t.delChoose}</button></div>
          {partner && <label className="switch-row"><span>{t.delAlsoPartner.replace('{name}', partner)}</span><input type="checkbox" role="switch" className="switch" checked={clearing.partner} onChange={e => setClearing({ ...clearing, partner: e.target.checked })} /></label>}
          <p className="muted small">{clearing.partner ? t.delHintPartner.replace('{name}', partner ?? '') : t.delHintMine}</p>
          <button type="button" className="ghost" onClick={() => void archive()}>📥 {t.chatArchiveFirst}</button>
          <div className="row"><button type="button" className="link" onClick={() => setClearing(null)}>{t.cancel}</button><button type="button" className="danger-btn" onClick={() => void clearHistory()}>{t.delete}</button></div>
        </div>
      </div>}

      {ack && <div className="sheet-backdrop" onClick={() => setAck(null)}>
        <div className="card sheet clear-sheet ack-sheet" role="alertdialog" aria-modal="true" aria-labelledby="ack-title" onClick={e => e.stopPropagation()}>
          <h2 id="ack-title">🗑️ {t.ackChip.replace('{name}', ack.name).replace('{n}', String(ack.count))}</h2>
          {ack.step === 'ask' ? <>
            <p>{t.ackQuestion}</p>
            <div className="row"><button type="button" className="ghost" onClick={() => void answerAck(false)}>{t.ackNo}</button><button type="button" onClick={() => void answerAck(true)}>{t.ackYes}</button></div>
          </> : <>
            <p className="muted small">{t.ackExplainHint.replace('{name}', ack.name)}</p>
            <textarea value={ack.text} onChange={e => setAck({ ...ack, text: e.target.value })} rows={4} maxLength={1000} aria-label={t.ackExplainHint} />
            <div className="row"><button type="button" className="link" onClick={() => setAck({ ...ack, step: 'ask' })}>‹ {t.back}</button><button type="button" disabled={!ack.text.trim()} onClick={() => void answerAck(false)}>{t.ackSend}</button></div>
          </>}
        </div>
      </div>}
      <div className="chat-scroll" ref={scroller}>
        {state === 'loading' && <p className="chat-chip">{t.loading}</p>}
        {state === 'no_couple' && <section className="card soft chat-info"><p>{t.chatNoCouple}</p><Link className="btn" href="/accueil">{t.tabHome}</Link></section>}
        {state === 'no_partner' && <section className="card soft chat-info"><p>{t.chatNeedPartner}</p><Link className="btn" href="/accueil">{t.tabHome}</Link></section>}
        {state === 'ready' && <div className="chat" role="log" aria-live="polite" aria-label={t.chatTitle}>
          {hasMore && <button type="button" className="chat-chip older" onClick={() => void older()}>{t.loadOlder}</button>}
          {delReqs.filter(r => r.forMe).map(r => <div key={r.id} className="del-req card" role="alert">
            <p><strong>🗑️ {t.delReqTitle.replace('{name}', r.name).replace('{n}', String(r.count))}</strong></p>
            <p className="muted small">{({ day: t.delDay, week: t.delWeek, all: t.delAll, ids: t.delChoose } as Record<string, string>)[r.scope]}</p>
            <div className="row"><button type="button" className="ghost" onClick={() => void decide(r.id, false)}>{t.cDecline}</button><button type="button" className="danger-btn" onClick={() => void decide(r.id, true)}>{t.cAccept}</button></div>
          </div>)}
          {delReqs.filter(r => r.mine).map(r => <p key={r.id} className="chat-chip">⏳ {t.delWaiting.replace('{name}', partner ?? '').replace('{n}', String(r.count))}</p>)}
          {delNote && <p className="chat-chip ok" role="status">{delNote}</p>}
          {delEvents.map(e => <button key={e.id} type="button" className="chat-chip ack-chip" onClick={() => setAck({ id: e.id, count: e.count, name: e.name, step: 'ask', text: '' })}>
            🗑️ {t.ackChip.replace('{name}', e.name).replace('{n}', String(e.count))} · <u>{t.ackTap}</u></button>)}
          {cleared && delEvents.length === 0 && <p className="chat-chip">🗑️ {t.clearedBy.replace('{name}', cleared.by).replace('{date}', day(cleared.at))}</p>}
          {msgs.length === 0 && outbox.length === 0 && <p className="chat-chip">{t.chatEmpty}</p>}
          {hint && msgs.length > 0 && <p className="chat-chip hint-chip">💡 {t.msgHoldHint}</p>}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || day(prev.at) !== day(m.at);
            const first = newDay || !prev || prev.mine !== m.mine;
            return (
              <div key={m.id} className="chat-item">
                {newDay && <p className="chat-chip">{day(m.at)}</p>}
                <div className={`msg-row ${m.mine ? 'mine' : 'theirs'}`}>
                <span className="msg-av" aria-hidden="true">{first && (m.mine ? <Avatar avatar={me?.avatar} gender={me?.gender} size={30} /> : <Avatar avatar={me?.couple?.partner?.avatar} gender={me?.couple?.partner?.gender} size={30} />)}</span>
                <div className={`bubble ${m.mine ? 'mine' : 'theirs'}${first ? ' tail' : ''}${sel?.has(m.id) ? ' selected' : ''}`}
                  onPointerDown={() => holdStart(m)} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd}
                  onContextMenu={e => { e.preventDefault(); toggle(m.id); }}
                  onClick={e => { if (sel && !(e.target as HTMLElement).closest('button')) toggle(m.id); }}>
                  {m.kind === 'voice' && m.voice ? <VoicePlayer id={m.id} durationMs={m.voice.durationMs} /> : <span className="bubble-text">{m.body}</span>}
                  <span className="bubble-meta">{time(m.at)}{m.mine && <Ticks read={m.seq <= readUpTo} />}</span>
                </div>
                </div>
              </div>
            );
          })}
          {outbox.map(o => (
            <div key={o.clientId} className="chat-item">
              <div className="msg-row mine"><span className="msg-av" aria-hidden="true" />
              <button type="button" className={`bubble mine pending ${o.state}`} disabled={o.state === 'sending'} onClick={() => void deliver(o)}>
                <span className="bubble-text">{o.body}</span>
                <span className="bubble-meta">{o.state === 'sending' ? <svg className="ticks" viewBox="0 0 12 12" width="12" height="12" aria-label={t.msgSending}><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6 3.5V6l1.8 1.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg> : t.msgFailed}</span>
              </button>
              </div>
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
