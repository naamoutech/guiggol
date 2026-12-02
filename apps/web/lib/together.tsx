'use client';
// Accueil : « Ensemble depuis » + prochaine date, et question du jour (D-060).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { api, ApiError } from './api';
import { useI18n } from './i18n';
import { ErrorText } from './ui';
import { QUESTIONS } from '../../../packages/shared/src/questions';

export type Upcoming = { ref: string; kind: string; label: string | null; mine?: boolean; day: string; next: string; daysLeft: number; years: number | null };
export type Overview = { together: { id: string; day: string; days: number } | null; dates: { id: string; kind: string; label: string | null; day: string; yearly: boolean }[]; upcoming: Upcoming[] };

export function useDateLabel() {
  const { t } = useI18n();
  return (x: Upcoming) => x.kind === 'birthday' ? (x.mine ? t.datesMyBirthday : t.datesBirthday.replace('{name}', x.label ?? '')) : x.kind === 'together' ? t.datesTogether : x.kind === 'wedding' ? t.datesWedding : x.label ?? '';
}

export function TogetherCard() {
  const { t, locale } = useI18n(); const lang = locale === 'zh' ? 'zh-CN' : locale; const label = useDateLabel();
  const [ov, setOv] = useState<Overview | null>(null);
  const [day, setDay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { api<Overview>('/together').then(setOv, () => undefined); }, []);
  useEffect(load, [load]);
  if (!ov) return null;
  const save = (e: FormEvent) => { e.preventDefault(); api<Overview>('/together/dates', { kind: 'together', day }).then(setOv, x => setError(x instanceof ApiError ? x.code : 'default')); };
  const next = ov.upcoming.find(x => x.kind !== 'together' || x.daysLeft === 0) ?? ov.upcoming[0];
  return (
    <section className="card together-card" aria-labelledby="tog-title">
      {ov.together ? (
        <div className="tog-count">
          <p className="kicker" id="tog-title">{t.togSince}</p>
          <p className="tog-days">{t.togDays.replace('{n}', ov.together.days.toLocaleString(lang))}</p>
        </div>
      ) : (
        <form onSubmit={save} className="tog-form">
          <label id="tog-title">{t.togSet}<input type="date" value={day} max={new Date().toISOString().slice(0, 10)} onChange={e => setDay(e.target.value)} required /></label>
          <button disabled={!day}>{t.togSave}</button>
          <ErrorText code={error} />
        </form>
      )}
      {next && <Link href="/dates" className="tog-next">
        <span>{next.daysLeft === 0 ? '🎉' : '📅'} <strong>{label(next)}</strong>{next.years ? ` · ${t.datesYears.replace('{n}', String(next.years))}` : ''}</span>
        <span className="tog-when">{next.daysLeft === 0 ? t.togToday : t.togIn.replace('{n}', String(next.daysLeft))} ›</span>
      </Link>}
    </section>
  );
}

type Daily = { day: string; question: number; mine: string | null; partner: { answered: boolean; body: string | null } | null };

export function DailyCard({ partner }: { partner: string }) {
  const { t, locale } = useI18n();
  const [d, setD] = useState<Daily | null>(null);
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { api<Daily>('/daily').then(setD, () => undefined); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000); return () => clearInterval(i); }, [load]);
  if (!d || !d.partner) return null;
  const q = (QUESTIONS[locale as 'fr' | 'en' | 'zh'] ?? QUESTIONS.fr)[d.question] ?? '';
  const send = (e: FormEvent) => { e.preventDefault(); setError(null); api<Daily>('/daily', { body: text }).then(r => { setD(r); setEdit(false); setText(''); }, x => setError(x instanceof ApiError ? x.code : 'default')); };
  const showForm = !d.mine || edit;
  return (
    <section className="card daily-card" aria-labelledby="daily-title">
      <p className="kicker" id="daily-title">💬 {t.dailyTitle}</p>
      <p className="daily-q">{q}</p>
      {showForm ? (
        <form onSubmit={send}>
          {d.partner.answered && !d.mine && <p className="muted small">{t.dailyPartnerDone.replace('{name}', partner)}</p>}
          <textarea value={text} onChange={e => setText(e.target.value)} placeholder={t.dailyPlaceholder} aria-label={t.dailyPlaceholder} maxLength={500} rows={2} required />
          <button disabled={!text.trim()}>{t.dailySend}</button>
          <ErrorText code={error} />
        </form>
      ) : (
        <div className="daily-answers">
          <p><strong>{t.dailyYou} :</strong> {d.mine}</p>
          {d.partner.body ? <p><strong>{partner} :</strong> {d.partner.body}</p> : <p className="muted small">{t.dailyWaiting.replace('{name}', partner)}</p>}
          <button type="button" className="link" onClick={() => { setText(d.mine ?? ''); setEdit(true); }}>{t.dailyEdit}</button>
        </div>
      )}
      <p className="muted small">{t.dailyNoStreak}</p>
    </section>
  );
}
