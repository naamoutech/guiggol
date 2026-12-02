'use client';
// Nos dates (D-060) : début de l'histoire, mariage, dates libres ; anniversaires venant des profils.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { AppShell, ErrorText } from '../../lib/ui';
import { useDateLabel, type Overview } from '../../lib/together';

export default function Dates() {
  const { t, locale } = useI18n(); const label = useDateLabel();
  const [ov, setOv] = useState<Overview | null>(null);
  const [form, setForm] = useState<{ kind: 'together' | 'wedding' | 'custom'; label: string; day: string; yearly: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { api<Overview>('/together').then(setOv, x => setError(x instanceof ApiError ? x.code : 'default')); }, []);
  useEffect(load, [load]);
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
  const save = (e: FormEvent) => { e.preventDefault(); if (!form) return; setError(null);
    api<Overview>('/together/dates', { kind: form.kind, day: form.day, ...(form.kind === 'custom' ? { label: form.label, yearly: form.yearly } : {}) }).then(r => { setOv(r); setForm(null); }, x => setError(x instanceof ApiError ? x.code : 'default')); };
  const del = (id: string) => { if (window.confirm(t.delete + ' ?')) api<Overview>(`/together/dates/${id}/delete`, {}).then(setOv, x => setError(x instanceof ApiError ? x.code : 'default')); };
  const stored = (ref: string) => ov?.together?.id === ref || ov?.dates.some(d => d.id === ref);

  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/accueil" className="back-link" aria-label={t.back}>‹</Link><h1>{t.datesTitle}</h1></header>
      {ov?.together && <section className="card together-card"><div className="tog-count"><p className="kicker">{t.togSince}</p><p className="tog-days">{t.togDays.replace('{n}', ov.together.days.toLocaleString(lang))}</p><p className="muted small">{fmt(ov.together.day)}</p></div></section>}
      <button type="button" className="new-request-btn" onClick={() => setForm({ kind: ov?.together ? 'custom' : 'together', label: '', day: '', yearly: true })}>＋ {t.datesAdd}</button>
      <section className="card">
        {ov && ov.upcoming.length === 0 && <p className="muted">{t.datesNone}</p>}
        {ov?.upcoming.map(x => (
          <div key={x.ref} className="date-row">
            <span className="date-badge" aria-hidden="true">{x.kind === 'birthday' ? '🎂' : x.kind === 'together' ? '💞' : x.kind === 'wedding' ? '💍' : '📅'}</span>
            <span><strong>{label(x)}</strong><small className="muted">{fmt(x.next)}{x.years ? ` · ${t.datesYears.replace('{n}', String(x.years))}` : ''}</small></span>
            <span className="date-when">{x.daysLeft === 0 ? t.togToday : t.togIn.replace('{n}', String(x.daysLeft))}</span>
            {stored(x.ref) && <button type="button" className="link danger-link" onClick={() => del(x.ref)} aria-label={t.delete}>✕</button>}
          </div>
        ))}
        <p className="muted small">{t.datesHint}</p>
      </section>
      <ErrorText code={error} />
      {form && <div className="sheet-backdrop" onClick={() => setForm(null)}>
        <form onSubmit={save} className="card sheet clear-sheet" role="dialog" aria-modal="true" aria-labelledby="date-title" onClick={e => e.stopPropagation()}>
          <h2 id="date-title">{t.datesAdd}</h2>
          <div className="theme-chips">{([['together', t.datesTogether], ['wedding', t.datesWedding], ['custom', t.datesCustom]] as const).map(([k, l]) => <button key={k} type="button" className={`chip${form.kind === k ? ' on' : ''}`} aria-pressed={form.kind === k} onClick={() => setForm({ ...form, kind: k })}>{l}</button>)}</div>
          {form.kind === 'custom' && <label>{t.datesLabel}<input value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} maxLength={60} required /></label>}
          <label>{t.dateField}<input type="date" value={form.day} onChange={e => setForm({ ...form, day: e.target.value })} required /></label>
          {form.kind === 'custom' && <label className="switch-row"><span>{t.datesYearly}</span><input type="checkbox" role="switch" className="switch" checked={form.yearly} onChange={e => setForm({ ...form, yearly: e.target.checked })} /></label>}
          <ErrorText code={error} />
          <div className="row"><button type="button" className="link" onClick={() => setForm(null)}>{t.cancel}</button><button disabled={!form.day}>{t.togSave}</button></div>
        </form>
      </div>}
    </AppShell>
  );
}
