'use client';
// Nos projets (D-060) : liste partagée à cocher ensemble.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { AppShell, ErrorText } from '../../lib/ui';

type P = { id: string; text: string; mine: boolean; done: boolean; doneByMe: boolean };

export default function Projets() {
  const { t } = useI18n();
  const [list, setList] = useState<P[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const err = (x: unknown) => setError(x instanceof ApiError ? x.code : 'default');
  const load = useCallback(() => { api<P[]>('/projects').then(setList, err); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000); return () => clearInterval(i); }, [load]);
  const add = (e: FormEvent) => { e.preventDefault(); setError(null); api<P[]>('/projects', { text }).then(l => { setList(l); setText(''); }, err); };
  const todo = list?.filter(p => !p.done) ?? [], done = list?.filter(p => p.done) ?? [];
  const row = (p: P) => (
    <div className={`proj-row${p.done ? ' done' : ''}`}>
      <label><input type="checkbox" checked={p.done} onChange={() => api<P[]>(`/projects/${p.id}/toggle`, {}).then(setList, err)} /> <span>{p.text}</span></label>
      <button type="button" className="link danger-link" onClick={() => api<P[]>(`/projects/${p.id}/delete`, {}).then(setList, err)} aria-label={t.delete}>✕</button>
    </div>
  );
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/accueil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.projTitle}</h1></header>
      <form className="card proj-add" onSubmit={add}>
        <p className="muted small">{t.projHint}</p>
        <div className="row"><input value={text} onChange={e => setText(e.target.value)} placeholder={t.projPlaceholder} aria-label={t.projPlaceholder} maxLength={140} required /><button disabled={!text.trim()}>{t.projAdd}</button></div>
      </form>
      <section className="card">
        {list && list.length === 0 && <p className="muted">{t.projNone}</p>}
        {todo.map(p => <div key={p.id}>{row(p)}</div>)}
        {done.length > 0 && <><p className="muted small">✓ {t.projDone}</p>{done.map(p => <div key={p.id}>{row(p)}</div>)}</>}
      </section>
      <ErrorText code={error} />
    </AppShell>
  );
}
