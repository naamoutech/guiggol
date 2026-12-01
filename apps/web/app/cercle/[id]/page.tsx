'use client';
// Un échange du Cercle (D-051) : deux couples entiers, chaque partenaire lit tout.
// Rappel des règles avant un message au ton de séduction ; Signaler et Bloquer sur les messages des autres couples.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';
import { AppShell, ErrorText } from '../../../lib/ui';
import { themeLabel } from '../../../lib/cercle';

type M = { id: string; seq: number; mine: boolean; ownCouple: boolean; name: string; body: string; at: string };
type Feed = { id: string; theme: string; open: boolean; active: boolean; accepts: { count: number; needed: number; me: boolean }; couples: { names: string; mine: boolean; left: boolean }[]; messages: M[] };
const uuid = () => (crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export default function Echange() {
  const { t, locale } = useI18n(); const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [msgs, setMsgs] = useState<M[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [act, setAct] = useState<string | null>(null);
  const [reminder, setReminder] = useState<{ clientId: string; body: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const last = useRef(0); const endRef = useRef<HTMLDivElement>(null);
  const toBottom = () => requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));

  const merge = (list: M[]) => {
    if (!list.length) return;
    setMsgs(prev => { const seen = new Set(prev.map(m => m.id)); const add = list.filter(m => !seen.has(m.id)); return add.length ? [...prev, ...add].sort((a, b) => a.seq - b.seq) : prev; });
    last.current = Math.max(last.current, ...list.map(m => m.seq));
  };
  const load = useCallback(async () => {
    try { const f = await api<Feed>(`/cercle/groups/${id}/feed`, { after: last.current }); setFeed(f); if (f.messages.length) { merge(f.messages); toBottom(); } }
    catch (x) { setError(x instanceof ApiError ? x.code : 'default'); }
  }, [id]);
  useEffect(() => { void load(); const i = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 4000); return () => clearInterval(i); }, [load]);

  const post = async (clientId: string, body: string, confirm = false) => {
    setError(null);
    try { const m = await api<M>(`/cercle/groups/${id}/messages`, { clientId, body, ...(confirm ? { confirm: true } : {}) }); merge([m]); setText(''); setReminder(null); toBottom(); }
    catch (x) { if (x instanceof ApiError && x.code === 'cercle_reminder') setReminder({ clientId, body }); else setError(x instanceof ApiError ? x.code : 'default'); }
  };
  const send = (e: FormEvent) => { e.preventDefault(); const b = text.trim(); if (b) void post(uuid(), b); };
  const action = async (path: string, body: unknown, after?: () => void) => { setMenu(false); setAct(null); try { await api(path, body); after?.(); await load(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } };
  const report = (mid: string, reason: string) => action(`/cercle/messages/${mid}/report`, { reason }, () => setNote(reason === 'danger' ? t.cDangerHelp : t.cReported));
  const block = (mid: string) => { if (window.confirm(t.cBlockConfirm)) void action(`/cercle/messages/${mid}/block`, {}); };
  const remove = () => { if (window.confirm(t.cDeleteConfirm)) void action(`/cercle/groups/${id}/delete`, {}, () => router.replace('/cercle')); };

  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const time = (iso: string) => new Date(iso).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const others = feed?.couples.filter(c => !c.mine).map(c => c.names).join(' · ');

  return (
    <AppShell variant="chat">
      <header className="chat-head">
        <Link href="/cercle" className="chat-back" aria-label={t.back}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </Link>
        <span className="chat-avatar" aria-hidden="true">💬</span>
        <span className="chat-who"><strong>{feed ? themeLabel(t, feed.theme) : t.loading}</strong><small>{others ? `${t.cWith} ${others}` : ''}</small></span>
        <button type="button" className="chat-menu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={t.chatOptions}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="5" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="19" r="2" fill="currentColor" /></svg>
        </button>
        {menu && <div className="chat-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => void action(`/cercle/groups/${id}/archive`, { on: true }, () => router.replace('/cercle'))}>🗂️ {t.cArchive}</button>
          {feed?.open && <button type="button" role="menuitem" onClick={() => void action(`/cercle/groups/${id}/leave`, {})}>🚪 {t.cLeave}</button>}
          <button type="button" role="menuitem" className="danger-link" onClick={remove}>🗑️ {t.cDelete}</button>
        </div>}
      </header>

      <div className="chat-scroll">
        <div className="chat" role="log" aria-live="polite">
          <p className="chat-chip cercle-warn">{t.cProWarning}</p>
          {feed?.open && !feed.active && <section className="card pending-card">
            <p><strong>⏳ {t.cPendingEx}</strong></p>
            <p className="muted small">{t.cPendingText}</p>
            <p className="small">{t.cAcceptsCount.replace('{n}', String(feed.accepts.count)).replace('{needed}', String(feed.accepts.needed))}</p>
            {feed.accepts.me ? <p className="ok small">✓ {t.cAcceptedEx}</p> : <button type="button" onClick={() => void action(`/cercle/groups/${id}/accept`, {})}>{t.cAcceptEx}</button>}
          </section>}
          {msgs.map(m => (
            <div key={m.id} className="chat-item">
              <div className={`bubble ${m.ownCouple ? 'mine' : 'theirs'} tail`}>
                {!m.mine && <span className="bubble-name">{m.name}</span>}
                <span className="bubble-text">{m.body}</span>
                <span className="bubble-meta">{time(m.at)}
                  {!m.ownCouple && <button type="button" className="msg-more" onClick={() => setAct(act === m.id ? null : m.id)} aria-label={t.cReport} aria-expanded={act === m.id}>⋯</button>}
                </span>
                {act === m.id && <div className="msg-actions" role="menu">
                  {([['seduction', t.rSeduction], ['insult', t.rInsult], ['spam', t.rSpam], ['danger', t.rDanger], ['other', t.rOther]] as [string, string][]).map(([r, l]) =>
                    <button key={r} type="button" role="menuitem" onClick={() => void report(m.id, r)}>🚩 {t.cReport} · {l}</button>)}
                  <button type="button" role="menuitem" className="danger-link" onClick={() => block(m.id)}>⛔ {t.cBlock}</button>
                </div>}
              </div>
            </div>
          ))}
          {feed && !feed.open && <p className="chat-chip">{t.cGroupClosed}</p>}
          {note && <p className="chat-chip ok" role="status">{note}</p>}
          <div ref={endRef} />
        </div>
      </div>

      {reminder && <div className="sheet-backdrop" onClick={() => setReminder(null)}>
        <div className="card sheet clear-sheet" role="alertdialog" aria-modal="true" aria-labelledby="rem-title" onClick={e => e.stopPropagation()}>
          <h2 id="rem-title">⚠️ {t.cReminderTitle}</h2>
          <p>{t.cReminderText}</p>
          <div className="row"><button type="button" onClick={() => setReminder(null)}>{t.cEdit}</button><button type="button" className="ghost" onClick={() => void post(reminder.clientId, reminder.body, true)}>{t.cSendAnyway}</button></div>
        </div>
      </div>}

      {feed?.open && feed.active && <div className="chat-foot">
        <ErrorText code={error} />
        <form className="composer" onSubmit={send}>
          <span className="composer-pill"><textarea value={text} onChange={e => setText(e.target.value)} placeholder={t.cWrite} aria-label={t.cWrite} rows={1} maxLength={2000} /></span>
          <button type="submit" className="send-btn" disabled={!text.trim()} aria-label={t.sendMsg}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor" /></svg></button>
        </form>
      </div>}
      {!feed?.open && error && <ErrorText code={error} />}
    </AppShell>
  );
}
