'use client';
// Cercle d'échange (D-032, D-051) : échanges entre couples, toujours à plusieurs, jamais en tête-à-tête.
// Fermé tant que les deux partenaires n'ont pas accepté les règles ; ensuite : nos échanges, nos demandes,
// et les demandes des autres couples (même langue), avec mise en relation acceptée des deux côtés.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { AppShell, ErrorText } from '../../lib/ui';
import { THEMES, STAGES, themeLabel, stageLabel, type Theme } from '../../lib/cercle';

type State = { hasPartner: boolean; open: boolean; stage: string; banned: boolean; partnerBanned: boolean; warned: boolean; me: { consented: boolean; eligible: boolean }; partner: { name: string; consented: boolean; eligible: boolean } | null };
type Req = { id: string; mine: boolean; theme: string; intro: string; stage: string; names: string; at: string };
type Mine = {
  requests: { id: string; theme: string; intro: string; at: string; proposals: { id: string; names: string; stage: string; at: string }[] }[];
  groups: { id: string; theme: string; closed: boolean; archived: boolean; active: boolean; others: string; at: string; last: { body: string; at: string } | null }[];
};

export default function Cercle() {
  const { t } = useI18n(); const router = useRouter();
  const [take, setTake] = useState<Req | null>(null);
  const [st, setSt] = useState<State | null>(null);
  const [noCouple, setNoCouple] = useState(false);
  const [mine, setMine] = useState<Mine | null>(null);
  const [others, setOthers] = useState<Req[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ theme: Theme; intro: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api<State>('/cercle'); setSt(s);
      setMine(await api<Mine>('/cercle/mine'));
      if (s.open) setOthers(await api<Req[]>('/cercle/requests'));
    } catch (x) { if (x instanceof ApiError && x.code === 'no_couple') setNoCouple(true); else setError(x instanceof ApiError ? x.code : 'default'); }
  }, []);
  useEffect(() => { void load(); const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15000); return () => clearInterval(id); }, [load]);

  const run = async (fn: () => Promise<unknown>) => { setError(null); setBusy(true); try { await fn(); await load(); } catch (x) { setError(x instanceof ApiError ? x.code : 'default'); } finally { setBusy(false); } };
  const publish = (e: FormEvent) => { e.preventDefault(); if (!form) return; void run(async () => { await api('/cercle/requests', form); setForm(null); }); };
  const confirmTake = () => { const r = take; if (!r) return; setTake(null);
    void run(async () => { const g = await api<{ groupId: string }>(`/cercle/requests/${r.id}/take`, {}); router.push(`/cercle/${g.groupId}`); }); };
  const rules = [t.cercleR1, t.cercleR2, t.cercleR3, t.cercleR4, t.cercleR5, t.cercleR6];
  const groups = mine?.groups ?? [];
  const active = groups.filter(g => !g.archived); const archived = groups.filter(g => g.archived);

  return (
    <AppShell>
      <header className="page-head"><h1>{t.tabCercle}</h1></header>

      {noCouple && <section className="card soft"><p>{t.chatNoCouple}</p><Link className="btn" href="/accueil">{t.tabHome}</Link></section>}

      {st && !st.open && <section className="card cercle-card" aria-labelledby="cercle-title">
        <p className="kicker">{t.cercleKicker}</p>
        <h2 id="cercle-title" className="cercle-title">{t.cercleTitle}</h2>
        <p className="cercle-lead">{t.cercleLead}</p>
        <button type="button" className="ghost" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>{rulesOpen ? t.cercleRulesHide : t.cercleRulesBtn}</button>
        {rulesOpen && <ol className="cercle-rules">{rules.map(r => <li key={r}>{r}</li>)}</ol>}
        {st.banned ? <p className="error">{t.cBanned}</p>
          : st.partnerBanned ? <p className="error">{t.cPartnerBanned}</p>
          : !st.hasPartner ? <p className="info-box">{t.cNeedPartner}</p>
          : <>
            <ul className="consent-list">
              <li><span>{t.cYou}</span><span className={st.me.consented ? 'ok' : 'muted'}>{st.me.consented ? `✓ ${t.cAccepted}` : t.cWaiting}</span></li>
              {st.partner && <li><span>{st.partner.name}</span><span className={st.partner.consented ? 'ok' : 'muted'}>{st.partner.consented ? `✓ ${t.cAccepted}` : t.cWaiting}</span></li>}
            </ul>
            <p className="muted small">{t.cBothNeeded}</p>
            {!st.me.eligible && <p className="error">{t.cNotEligible}</p>}
            {st.me.consented
              ? <button type="button" className="ghost" disabled={busy} onClick={() => void run(() => api('/cercle/consent', { on: false }))}>{t.cConsentWithdraw}</button>
              : <button type="button" disabled={busy || !st.me.eligible} onClick={() => { setRulesOpen(true); void run(() => api('/cercle/consent', { on: true })); }}>{t.cConsentMe}</button>}
          </>}
      </section>}

      {st?.open && <>
        <button type="button" className="new-request-btn" onClick={() => setForm({ theme: 'communication', intro: '' })} disabled={others.filter(r => r.mine).length >= 3}>＋ {t.cNewRequest}</button>

        <section className="card" aria-labelledby="board-title">
          <h2 id="board-title">{t.cBoard}</h2>
          {others.length === 0 && <p className="muted">{t.cNoOthers}</p>}
          {others.map(r => (
            <div key={r.id} className={`card soft request${r.mine ? ' mine-request' : ''}`}>
              <p className="row"><span className="theme-tag">{themeLabel(t, r.theme)}</span><small className="muted">{r.names} · {stageLabel(t, r.stage)}</small></p>
              <p>{r.intro}</p>
              {r.mine
                ? <p className="row"><span className="ok small">✓ {t.cMine}</span><button type="button" className="link" disabled={busy} onClick={() => void run(() => api(`/cercle/requests/${r.id}/close`, {}))}>{t.cCloseRequest}</button></p>
                : <button type="button" disabled={busy} onClick={() => setTake(r)}>{t.cTake}</button>}
            </div>
          ))}
        </section>

        <section className="card cercle-status">
          <p className="row"><strong className="ok">✓ {t.cOpenTitle}</strong>
            <button type="button" className="link" disabled={busy} onClick={() => void run(() => api('/cercle/consent', { on: false }))}>{t.cConsentWithdraw}</button></p>
          {st.warned && <p className="info-box">{t.cWarned}</p>}
          <label>{t.cStage}
            <select value={st.stage} onChange={e => void run(() => api('/cercle/stage', { stage: e.target.value }))}>
              {STAGES.map(s => <option key={s} value={s}>{stageLabel(t, s)}</option>)}
            </select>
          </label>
          <button type="button" className="link" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>{rulesOpen ? t.cercleRulesHide : t.cercleRulesBtn}</button>
          {rulesOpen && <ol className="cercle-rules">{rules.map(r => <li key={r}>{r}</li>)}</ol>}
        </section>

        <section className="card" aria-labelledby="ex-title">
          <h2 id="ex-title">{t.cMyExchanges}</h2>
          {active.length === 0 && <p className="muted">{t.cNoExchanges}</p>}
          {active.map(g => <GroupRow key={g.id} g={g} />)}
          {archived.length > 0 && <button type="button" className="link" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>{t.cArchived} ({archived.length})</button>}
          {showArchived && archived.map(g => <GroupRow key={g.id} g={g} />)}
        </section>

        {form && <div className="sheet-backdrop" onClick={() => setForm(null)}>
          <form onSubmit={publish} className="card sheet clear-sheet" role="dialog" aria-modal="true" aria-labelledby="new-title" onClick={e => e.stopPropagation()}>
            <h2 id="new-title">{t.cNewRequest}</h2>
            <p className="muted small">{t.cTheme}</p>
            <div className="theme-chips">{THEMES.map(x => <button key={x} type="button" className={`chip${form.theme === x ? ' on' : ''}`} aria-pressed={form.theme === x} onClick={() => setForm({ ...form, theme: x })}>{themeLabel(t, x)}</button>)}</div>
            <label>{t.cIntro}<textarea value={form.intro} onChange={e => setForm({ ...form, intro: e.target.value })} maxLength={280} rows={3} required autoFocus /></label>
            <ErrorText code={error} />
            <div className="row"><button type="button" className="link" onClick={() => setForm(null)}>{t.cancel}</button><button disabled={busy || !form.intro.trim()}>{t.cPublish}</button></div>
          </form>
        </div>}

        {take && <div className="sheet-backdrop" onClick={() => setTake(null)}>
          <div className="card sheet clear-sheet" role="alertdialog" aria-modal="true" aria-labelledby="take-title" onClick={e => e.stopPropagation()}>
            <h2 id="take-title">{t.cTakeTitle}</h2>
            <p><span className="theme-tag">{themeLabel(t, take.theme)}</span></p>
            <p>{take.intro}</p>
            <p className="muted small">{t.cTakeText.replace('{names}', take.names).replace('{theme}', themeLabel(t, take.theme))}</p>
            <div className="row"><button type="button" className="link" onClick={() => setTake(null)}>{t.cancel}</button><button type="button" onClick={confirmTake}>{t.cConfirm}</button></div>
          </div>
        </div>}
        <p className="muted small center">{t.cProWarning}</p>
      </>}

      {!st?.open && groups.length > 0 && <section className="card"><h2>{t.cMyExchanges}</h2>{groups.map(g => <GroupRow key={g.id} g={g} />)}</section>}
      <ErrorText code={error} />
    </AppShell>
  );
}

function GroupRow({ g }: { g: Mine['groups'][number] }) {
  const { t } = useI18n();
  return (
    <Link href={`/cercle/${g.id}`} className="menu-row group-row">
      <span className="group-dot" aria-hidden="true">💬</span>
      <span><strong>{themeLabel(t, g.theme)}</strong><small className="muted">{t.cWith} {g.others || '…'}{g.closed ? ` · ${t.cClosedEx}` : !g.active ? ` · ${t.cPendingEx}` : ''}</small>
        {g.last && <small className="muted ellipsis">{g.last.body}</small>}</span>
      <span className="chev" aria-hidden="true">›</span>
    </Link>
  );
}
