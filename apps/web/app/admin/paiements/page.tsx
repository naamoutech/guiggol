'use client';
// Validation des paiements Orange Money (D-089), réservée à l'équipe (rôle d'administration ou e-mail autorisé,
// contrôlé par le serveur). L'équipe saisit le taux du jour : la validation n'est possible que si le montant
// déclaré atteint au moins 98 % du montant attendu (même contrôle côté serveur et en base).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';
import { AppShell, ErrorText } from '../../../lib/ui';
import { orangeMoneyCheck } from '../../../../../packages/shared/src/subscription';

type Status = 'pending' | 'approved' | 'rejected';
interface Pay {
  id: string; createdAt: string; userName: string; amountDeclared: number; months: number; transactionRef: string; senderPhone: string;
  status: Status; ratePerUsd: number | null; amountExpected: number | null; rejectReason: string | null; decidedAt: string | null;
}
const RATE_KEY = 'guiggol.admin.rate';

export default function AdminPaiements() {
  const { t, locale } = useI18n();
  const lang = locale === 'zh' ? 'zh-CN' : locale;
  const n = (x: number) => x.toLocaleString(lang);
  const when = (iso: string) => new Date(iso).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const [tab, setTab] = useState<Status>('pending');
  const [list, setList] = useState<Pay[] | null>(null);
  const [rate, setRate] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { try { setRate(localStorage.getItem(RATE_KEY) ?? ''); } catch { /* sans mémoire */ } }, []);
  const load = useCallback(() => { setError(null); api<Pay[]>(`/admin/payments/${tab}`).then(setList, x => setError(x instanceof ApiError ? x.code : 'default')); }, [tab]);
  useEffect(() => { setList(null); load(); }, [load]);
  const rateNum = Number(rate.replace(/\s/g, '').replace(',', '.'));
  const saveRate = (v: string) => { setRate(v); try { localStorage.setItem(RATE_KEY, v); } catch { /* sans mémoire */ } };

  const decide = async (p: Pay, approve: boolean) => {
    setError(null); setDone(false); setBusy(p.id);
    try {
      await api(`/admin/payments/${p.id}/decide`, approve ? { approve: true, rate: rateNum } : { approve: false, reason: (reasons[p.id] ?? '').trim() });
      setDone(true); load();
    } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(null); }
  };

  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/abonnement" className="back-link" aria-label={t.back}>‹</Link><h1>{t.admPayTitle}</h1></header>
      <div className="adm-tabs" role="group">
        {(['pending', 'approved', 'rejected'] as const).map(s => <button key={s} type="button" aria-pressed={tab === s} onClick={() => setTab(s)}>{s === 'pending' ? t.admPending : s === 'approved' ? t.admApproved : t.admRejected}</button>)}
      </div>
      {tab === 'pending' && <section className="card"><label>{t.admRate}<input inputMode="decimal" value={rate} onChange={e => saveRate(e.target.value)} placeholder="8650" /></label></section>}
      {done && <p className="info-box" role="status">✓ {t.admDone}</p>}
      <section className="card adm-list stack">
        {list && list.length === 0 && <p className="muted">{t.admNone}</p>}
        {list?.map(p => {
          let chk: ReturnType<typeof orangeMoneyCheck> | null = null;
          if (p.status === 'pending' && rateNum > 0) { try { chk = orangeMoneyCheck(p.amountDeclared, p.months, rateNum); } catch { chk = null; } }
          return (
            <article key={p.id} className="adm-item">
              <p><strong>{t.admDeclared.replace('{a}', n(p.amountDeclared)).replace('{n}', String(p.months))}</strong></p>
              <p className="muted small">{t.admFrom.replace('{name}', p.userName).replace('{phone}', p.senderPhone).replace('{ref}', p.transactionRef)} · {when(p.createdAt)}</p>
              {p.status === 'pending' && chk && <p className={`adm-check ${chk.ok ? 'ok' : 'low'}`}>{chk.ok ? '✓' : '✕'} {chk.ok ? t.admOk : t.admLow} · {t.admExpected.replace('{e}', n(chk.expected)).replace('{m}', n(chk.minimum))}</p>}
              {p.status === 'approved' && p.amountExpected != null && <p className="muted small">{t.admExpected.replace('{e}', n(p.amountExpected)).replace('{m}', n(Math.ceil(p.amountExpected * 0.98)))} · {p.decidedAt && when(p.decidedAt)}</p>}
              {p.status === 'rejected' && <p className="muted small">{p.rejectReason} · {p.decidedAt && when(p.decidedAt)}</p>}
              {p.status === 'pending' && <>
                <label>{t.admReason}<input maxLength={300} value={reasons[p.id] ?? ''} onChange={e => setReasons({ ...reasons, [p.id]: e.target.value })} /></label>
                <div className="adm-actions">
                  <button type="button" disabled={busy === p.id || !chk?.ok} onClick={() => void decide(p, true)}>{t.admApprove}</button>
                  <button type="button" className="danger-btn" disabled={busy === p.id || !(reasons[p.id] ?? '').trim()} onClick={() => void decide(p, false)}>{t.admReject}</button>
                </div>
              </>}
            </article>
          );
        })}
      </section>
      <ErrorText code={error} />
    </AppShell>
  );
}
