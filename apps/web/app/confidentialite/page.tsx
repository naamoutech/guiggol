'use client';
// Centre de confidentialité (B-21) : ce que voit le partenaire, ce que voit l'équipe, export (B-20),
// quitter l'espace couple (D-024), supprimer son compte (D-023). Chemin promis par la page juridique
// « Supprimer votre compte » : Profil → Confidentialité → Supprimer mon compte.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Memory } from '../../lib/api';
import { PasswordInput } from '../../lib/fields';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';

const WORDS = { fr: 'SUPPRIMER', en: 'DELETE', zh: '删除' } as const;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export default function Confidentialite() {
  const { t, s, locale } = useI18n(); const router = useRouter();
  const { me, error, setError, reload } = useMe();
  const [counts, setCounts] = useState<{ p: number; c: number } | null>(null);
  const [exported, setExported] = useState(false);
  const [leaving, setLeaving] = useState(false); const [left, setLeft] = useState(false);
  const [del, setDel] = useState({ word: '', password: '' }); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api<{ items: Memory[] }>('/memories'); const mine = r.items.filter(m => m.mine); setCounts({ p: mine.filter(m => m.visibility === 'personal').length, c: mine.filter(m => m.visibility === 'couple').length }); }
    catch { /* affiché par useMe si la session est refusée */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => { setError(null); setBusy(true); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); } };

  const exportData = () => run(async () => {
    const data = await api('/account/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `guiggol-export-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setExported(true);
  });
  const leave = () => run(async () => { await api('/couple/leave', {}); setLeaving(false); setLeft(true); await reload(); await load(); });
  const deleteAccount = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    await api('/account/delete', { word: del.word, ...(del.password ? { password: del.password } : {}) });
    try { sessionStorage.clear(); } catch { /* ignoré */ }
    router.replace('/connexion');
  }); };

  const word = WORDS[locale];
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil/reglages" className="back-link" aria-label={t.back}>‹</Link><h1>{t.privacy}</h1></header>

      <section className="card soft">
        <p>{t.privacyIntro}</p>
        <p className="muted">{t.privacyPartner}</p>
        <p className="muted">{t.privacyTeam}</p>
        <p className="muted">{s.privacy.noE2EE}</p>
        {counts && <p><strong>{fill(t.privacyStats, counts)}</strong></p>}
        {me?.couple?.partner && <Link className="link" href="/souvenirs">{t.viewAsPartner}</Link>}
      </section>

      <section className="card" aria-labelledby="export-title">
        <h2 id="export-title">{s.privacy.exportData}</h2>
        <p className="muted">{t.exportHint}</p>
        {exported && <p className="ok" role="status">✓ {t.exportReady}</p>}
        <button className="ghost" onClick={() => void exportData()} disabled={busy}>{s.privacy.exportData}</button>
      </section>

      {(me?.couple || left) && <section className="card" aria-labelledby="leave-title">
        <h2 id="leave-title">{s.couple.leave}</h2>
        {left ? <p className="ok" role="status">✓ {t.leaveDone}</p> : <>
          <p className="muted">{t.leaveHint}</p>
          {leaving
            ? <div className="row"><span>{t.leaveConfirm}</span><button className="danger-btn" onClick={() => void leave()} disabled={busy}>{t.yes}</button><button className="link" onClick={() => setLeaving(false)}>{t.no}</button></div>
            : <button className="ghost" onClick={() => setLeaving(true)}>{s.couple.leave}</button>}
        </>}
      </section>}

      <form className="card" onSubmit={deleteAccount} aria-labelledby="delete-title">
        <h2 id="delete-title" className="danger">{s.privacy.deleteAccount}</h2>
        <p className="muted">{t.deleteHint}</p>
        <label>{fill(t.deleteWord, { w: word })}<input value={del.word} onChange={e => setDel({ ...del, word: e.target.value })} autoComplete="off" required /></label>
        <label>{t.passwordConfirm}<PasswordInput value={del.password} onChange={v => setDel(x => ({ ...x, password: v }))} autoComplete="current-password" /></label>
        <p className="muted">{t.recentLoginHint}</p>
        <button className="danger-btn" disabled={busy || del.word.trim().toUpperCase() !== word.toUpperCase()}>{t.deleteBtn}</button>
      </form>

      <ErrorText code={error} />

      <section className="card soft">
        <h2>{t.legalLinks}</h2>
        <a className="link" href={`https://guiggol.com/${locale === 'fr' ? 'confidentialite' : 'en/privacy'}/`} target="_blank" rel="noopener noreferrer">{t.policyLink}</a>
        <a className="link" href={`https://guiggol.com/${locale === 'fr' ? 'conditions' : 'en/terms'}/`} target="_blank" rel="noopener noreferrer">{t.termsLink}</a>
      </section>
    </AppShell>
  );
}
