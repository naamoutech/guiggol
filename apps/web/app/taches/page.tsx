'use client';
// Tâches du couple (D-075) : identifier, prioriser, assigner, planifier, suivre.
// Rappel par notification à l'échéance, même téléphone verrouillé.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';
import { PushCard } from '../../lib/push-card';

type Pri = 'high' | 'medium' | 'low'; type St = 'todo' | 'doing' | 'done'; type As = 'me' | 'partner' | 'both';
type Task = { id: string; title: string; notes: string | null; priority: Pri; status: St; assign: As; dueAt: string | null; remindMinutes: number; overdue: boolean };
type Form = { title: string; notes: string; priority: Pri; assign: As; due: string; remindMinutes: number };
const EMPTY: Form = { title: '', notes: '', priority: 'medium', assign: 'both', due: '', remindMinutes: 0 };
const pad = (n: number) => String(n).padStart(2, '0');
const toLocal = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export default function Taches() {
  const { t, locale } = useI18n(); const { me } = useMe();
  const partner = me?.couple?.partner?.displayName.split(' ')[0] ?? '';
  const [list, setList] = useState<Task[] | null>(null);
  const [filter, setFilter] = useState<St | 'all'>('todo');
  const [form, setForm] = useState<Form>(EMPTY);
  const [more, setMore] = useState(false);
  const [edit, setEdit] = useState<{ id: string; f: Form } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const err = (x: unknown) => setError(x instanceof ApiError ? x.code : 'default');
  const load = useCallback(() => { api<Task[]>('/tasks').then(setList, err); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000); return () => clearInterval(i); }, [load]);

  const payload = (f: Form) => ({ title: f.title, notes: f.notes, priority: f.priority, assign: f.assign, dueAt: f.due ? new Date(f.due).toISOString() : '', remindMinutes: f.remindMinutes });
  const add = (e: FormEvent) => { e.preventDefault(); setError(null); api<Task[]>('/tasks', payload(form)).then(l => { setList(l); setForm(EMPTY); setMore(false); setFilter('todo'); }, err); };
  const patch = (id: string, body: object) => api<Task[]>(`/tasks/${id}`, body).then(setList, err);
  const save = (e: FormEvent) => { e.preventDefault(); if (!edit) return; patch(edit.id, payload(edit.f)).then(() => setEdit(null)); };
  const del = (id: string) => { if (window.confirm(`${t.delete} ?`)) api<Task[]>(`/tasks/${id}/delete`, {}).then(l => { setList(l); setEdit(null); }, err); };

  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const when = (iso: string) => new Date(iso).toLocaleString(lang, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const priLabel = (p: Pri) => ({ high: t.tkHigh, medium: t.tkMedium, low: t.tkLow })[p];
  const asLabel = (a: As) => a === 'me' ? t.tkMe : a === 'partner' ? (partner || t.tkBoth) : t.tkBoth;
  const shown = (list ?? []).filter(x => filter === 'all' || x.status === filter);
  const done = (list ?? []).filter(x => x.status === 'done').length, total = list?.length ?? 0;
  const count = (s: St) => (list ?? []).filter(x => x.status === s).length;

  // Fonction de rendu (et non composant) : les champs gardent le focus pendant la saisie.
  const options = (f: Form, set: (f: Form) => void) => (
    <div className="tk-options">
      <p className="muted small">{t.tkPriority}</p>
      <div className="theme-chips">{(['high', 'medium', 'low'] as Pri[]).map(p => <button key={p} type="button" className={`chip pri-${p}${f.priority === p ? ' on' : ''}`} aria-pressed={f.priority === p} onClick={() => set({ ...f, priority: p })}>{priLabel(p)}</button>)}</div>
      <p className="muted small">{t.tkAssign}</p>
      <div className="theme-chips">{(['me', 'partner', 'both'] as As[]).filter(a => a !== 'partner' || partner).map(a => <button key={a} type="button" className={`chip${f.assign === a ? ' on' : ''}`} aria-pressed={f.assign === a} onClick={() => set({ ...f, assign: a })}>{asLabel(a)}</button>)}</div>
      <div className="form-row">
        <label>{t.tkDue}<input type="datetime-local" value={f.due} onChange={e => set({ ...f, due: e.target.value })} /></label>
        <label>{t.tkRemind}<select value={f.remindMinutes} onChange={e => set({ ...f, remindMinutes: Number(e.target.value) })} disabled={!f.due}>
          <option value={0}>{t.tkR0}</option><option value={10}>{t.tkR10}</option><option value={60}>{t.tkR60}</option><option value={1440}>{t.tkR1440}</option></select></label>
      </div>
      <label>{t.tkNotes}<textarea value={f.notes} onChange={e => set({ ...f, notes: e.target.value })} maxLength={500} rows={2} /></label>
    </div>
  );

  return (
    <AppShell>
      <header className="page-head"><h1>{t.tkTitle}</h1></header>
      <form className="card tk-add" onSubmit={add}>
        <div className="row tk-quick"><input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder={t.tkPlaceholder} aria-label={t.tkNew} maxLength={120} required /><button disabled={!form.title.trim()}>{t.tkAdd}</button></div>
        <button type="button" className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? `▴ ${t.tkLess}` : `▾ ${t.tkMore}`}</button>
        {more && options(form, setForm)}
      </form>

      {total > 0 && <div className="tk-progress"><div className="trial-bar" aria-hidden="true"><span style={{ width: `${Math.round(done / total * 100)}%` }} /></div><small className="muted">{t.tkProgress.replace('{d}', String(done)).replace('{t}', String(total))}</small></div>}

      <div className="seg tk-filter" role="tablist">
        {([['todo', t.tkTodo, count('todo')], ['doing', t.tkDoing, count('doing')], ['done', t.tkDone, count('done')], ['all', t.tkAll, total]] as [St | 'all', string, number][]).map(([k, l, n]) =>
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} <span className="tk-count">{n}</span></button>)}
      </div>

      <section className="tk-list">
        {list && shown.length === 0 && <p className="card soft center muted">{t.tkNone}</p>}
        {shown.map(x => (
          <article key={x.id} className={`card tk-item pri-${x.priority}${x.status === 'done' ? ' done' : ''}${x.overdue ? ' overdue' : ''}`}>
            <div className="tk-main">
              <input type="checkbox" className="tk-check" checked={x.status === 'done'} aria-label={t.tkFinish} onChange={() => patch(x.id, { status: x.status === 'done' ? 'todo' : 'done' })} />
              <button type="button" className="tk-text" onClick={() => setEdit({ id: x.id, f: { title: x.title, notes: x.notes ?? '', priority: x.priority, assign: x.assign, due: toLocal(x.dueAt), remindMinutes: x.remindMinutes } })}>
                <strong>{x.title}</strong>
                <span className="tk-meta">
                  <span className={`tk-pri pri-${x.priority}`}>{priLabel(x.priority)}</span>
                  <span>👤 {asLabel(x.assign)}</span>
                  {x.dueAt && <span className={x.overdue ? 'tk-late' : ''}>⏰ {when(x.dueAt)}{x.overdue ? ` · ${t.tkOverdue}` : ''}</span>}
                  {x.status === 'doing' && <span className="tk-doing">▶ {t.tkDoing}</span>}
                </span>
              </button>
            </div>
            {x.status !== 'done' && <button type="button" className="ghost tk-step" onClick={() => patch(x.id, { status: x.status === 'todo' ? 'doing' : 'done' })}>{x.status === 'todo' ? t.tkStart : t.tkFinish}</button>}
          </article>
        ))}
      </section>
      <p className="muted small center">{t.tkHint}</p>
      <PushCard compact />
      <ErrorText code={error} />

      {edit && <div className="sheet-backdrop" onClick={() => setEdit(null)}>
        <form onSubmit={save} className="card sheet clear-sheet" role="dialog" aria-modal="true" aria-labelledby="tk-edit" onClick={e => e.stopPropagation()}>
          <h2 id="tk-edit">{t.tkEdit}</h2>
          <label>{t.tkNew}<input value={edit.f.title} onChange={e => setEdit({ ...edit, f: { ...edit.f, title: e.target.value } })} maxLength={120} required /></label>
          {options(edit.f, f => setEdit({ ...edit, f }))}
          <ErrorText code={error} />
          <div className="row"><button type="button" className="link danger-link" onClick={() => del(edit.id)}>{t.delete}</button><button disabled={!edit.f.title.trim()}>{t.tkSave}</button></div>
        </form>
      </div>}
    </AppShell>
  );
}
