'use client';
// Souvenirs (Phase 2) : ajout avec photo facultative, portée choisie avant l'envoi (personnel par défaut),
// partage et retrait, modification avec contrôle de version, suppression, « Voir comme mon partenaire ».
// « Sauvegardé » n'apparaît qu'après la vérification du serveur (taille, empreinte, type, aucune position GPS).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Memory, type UploadTarget } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText, SyncBadge, useOnline } from '../../lib/ui';
import { preparePhoto, putPhoto, formatBytes, type PreparedPhoto } from '../../lib/photo';

type ListResp = { items: Memory[]; usage: { bytes: number; quota: number } };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export default function Souvenirs() {
  const { t, s, locale } = useI18n(); const online = useOnline();
  const { me, error, setError } = useMe();
  const [list, setList] = useState<ListResp | null>(null);
  const [partnerView, setPartnerView] = useState<Memory[] | null>(null);
  const [form, setForm] = useState({ title: '', note: '', takenOn: '', visibility: 'personal' as 'personal' | 'couple' });
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [step, setStep] = useState<'idle' | 'preparing' | 'uploading'>('idle');
  const [editing, setEditing] = useState<{ id: string; title: string; note: string; version: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [revoked, setRevoked] = useState<string | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const openAdd = () => { const d = sheet.current; if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); } };
  const closeAdd = () => { const d = sheet.current; if (d?.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); } };
  const blobs = useRef(new Map<string, PreparedPhoto>()); // photos préparées, gardées pour réessayer l'envoi
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try { setList(await api<ListResp>('/memories')); }
    catch (x) { if (!(x instanceof ApiError && x.status === 401)) setError(x instanceof ApiError ? x.code : 'default'); }
  }, [setError]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); } catch (x) { setError(x instanceof ApiError ? x.code : x instanceof Error && x.message === 'network' ? 'network' : 'default'); } };
  const hasPartner = !!me?.couple?.partner;
  const partnerName = me?.couple?.partner?.displayName ?? '';

  const pick = (f: File | undefined) => run(async () => {
    if (!f) { setPhoto(null); return; }
    setStep('preparing');
    try { setPhoto(await preparePhoto(f)); } finally { setStep('idle'); }
  });

  /** Envoie la photo puis demande la vérification ; en cas d'échec, le souvenir reste « Échec, réessayer ». */
  const sendPhoto = async (id: string, upload: UploadTarget, p: PreparedPhoto) => {
    setStep('uploading');
    try {
      await putPhoto(upload, p.blob);
      await api(`/memories/${id}/complete`, {});
      blobs.current.delete(id);
    } finally { setStep('idle'); await load(); }
  };

  const add = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    if (!online) throw new ApiError('network', 0);
    const r = await api<{ id: string; upload: UploadTarget | null }>('/memories', {
      title: form.title, visibility: form.visibility,
      ...(form.note.trim() ? { note: form.note } : {}), ...(form.takenOn ? { takenOn: form.takenOn } : {}),
      ...(photo ? { photo: { type: photo.type, size: photo.size, sha256: photo.sha256 } } : {}),
    });
    const p = photo;
    closeAdd();
    setForm({ title: '', note: '', takenOn: '', visibility: 'personal' }); setPhoto(null); if (fileInput.current) fileInput.current.value = '';
    if (r.upload && p) { blobs.current.set(r.id, p); await sendPhoto(r.id, r.upload, p); } else await load();
  }); };

  const retry = (id: string) => run(async () => {
    const p = blobs.current.get(id);
    if (!p) throw new ApiError('upload_missing', 409);
    const r = await api<{ upload: UploadTarget }>(`/memories/${id}/upload`, {});
    await sendPhoto(id, r.upload, p);
  });
  const share = (id: string) => run(async () => { await api(`/memories/${id}/share`, {}); setRevoked(null); await load(); if (partnerView) await openPartnerView(); });
  const revoke = (id: string) => run(async () => { await api(`/memories/${id}/revoke`, {}); setRevoked(id); await load(); if (partnerView) await openPartnerView(); });
  const remove = (id: string) => run(async () => { await api(`/memories/${id}`, undefined, 'DELETE'); setConfirmDel(null); await load(); });
  const saveEdit = (e: FormEvent) => { e.preventDefault(); if (!editing) return; void run(async () => {
    try { await api(`/memories/${editing.id}`, { title: editing.title, version: editing.version, ...(editing.note.trim() ? { note: editing.note } : {}) }); setEditing(null); }
    finally { await load(); }
  }); };
  const openPartnerView = async () => { setPartnerView((await api<{ items: Memory[] }>('/memories/partner-view')).items); };

  const dateFmt = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(locale === 'zh' ? 'zh-CN' : locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const shown = partnerView ?? list?.items ?? [];

  return (
    <AppShell>
      <div className="row page-head">
        <h1>{t.memTitle}</h1>
        {hasPartner && <button className="ghost" aria-pressed={!!partnerView} onClick={() => void run(async () => { if (partnerView) setPartnerView(null); else await openPartnerView(); })}>
          {partnerView ? t.viewAsMe : me?.couple?.partner?.gender === 'female' ? t.viewAsPartnerF : me?.couple?.partner?.gender === 'male' ? t.viewAsPartnerM : t.viewAsPartner}
        </button>}
      </div>

      {partnerView && <p className="notice" role="status">{t.partnerSees}</p>}

      {!partnerView && <button type="button" className="add-mem" onClick={openAdd}><span aria-hidden="true">＋</span> {t.addMemory}</button>}

      {!partnerView && <dialog ref={sheet} className="sheet" aria-labelledby="add-title" onClick={e => { if (e.target === e.currentTarget) closeAdd(); }}>
      <form className="card" onSubmit={add}>
        <div className="row">
          <h2 id="add-title">{t.addMemory}</h2>
          <button type="button" className="field-icon close-sheet" onClick={closeAdd} aria-label={t.cancel}>✕</button>
        </div>
        <label>{t.memField}<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength={200} required /></label>
        <label>{t.memNote}<textarea value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={2000} rows={3} /></label>
        <label>{t.memDate}<input type="date" value={form.takenOn} onChange={e => setForm({ ...form, takenOn: e.target.value })} /></label>
        <label>{t.memPhoto}<input ref={fileInput} type="file" accept="image/*" onChange={e => void pick(e.target.files?.[0])} /></label>
        {photo && <img className="mem-photo" src={photo.preview} alt="" />}
        <p className="muted">{t.noLocation}</p>
        <fieldset className="vis">
          <legend>{s.visibility.chooseBeforeSend}</legend>
          <label className="check"><input type="radio" name="vis" checked={form.visibility === 'personal'} onChange={() => setForm({ ...form, visibility: 'personal' })} />{s.visibility.personal}</label>
          <label className="check"><input type="radio" name="vis" checked={form.visibility === 'couple'} disabled={!hasPartner} onChange={() => setForm({ ...form, visibility: 'couple' })} />{s.visibility.couple}</label>
          {!hasPartner && <p className="muted">{t.noPartnerYet}</p>}
        </fieldset>
        {!online && <p className="notice">{t.memNeedsNetwork}</p>}
        <button disabled={step !== 'idle' || !form.title.trim()}>{step === 'preparing' ? t.preparing : step === 'uploading' ? t.uploading : t.save}</button>
        <ErrorText code={error} />
      </form>
      </dialog>}
      <ErrorText code={error} />

      {list && !partnerView && <p className="muted">{fill(t.usage, { used: formatBytes(list.usage.bytes, locale), total: formatBytes(list.usage.quota, locale) })}</p>}

      {shown.length === 0 && <p className="muted">{partnerView ? t.partnerEmpty : list ? t.memEmpty : t.loading}</p>}

      <ul className="mems">
        {shown.map(m => (
          <li key={m.id} className="card mem">
            {m.photo && m.state === 'saved' && <img className="mem-photo" src={`/api/memories/${m.id}/photo`} alt={fill(t.photoAlt, { t: m.title })} loading="lazy" />}
            {editing?.id === m.id ? (
              <form onSubmit={saveEdit} className="stack">
                <label>{t.memField}<input value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} maxLength={200} required /></label>
                <label>{t.memNote}<textarea value={editing.note} onChange={e => setEditing({ ...editing, note: e.target.value })} maxLength={2000} rows={3} /></label>
                <div className="row"><button>{t.save}</button><button type="button" className="link" onClick={() => setEditing(null)}>{t.cancel}</button></div>
              </form>
            ) : <>
              <h3>{m.title}</h3>
              <p className="muted">{m.takenOn ? dateFmt(m.takenOn) : dateFmt(m.createdAt)}{!m.mine && ` · ${fill(t.fromPartner, { n: partnerName })}`}</p>
              {m.note && <p className="mem-note">{m.note}</p>}
            </>}
            <div className="row">
              <span className="muted">{m.visibility === 'couple' ? s.visibility.couple : s.visibility.personal}</span>
              <SyncBadge state={m.state} />
            </div>
            {m.photo && m.state === 'saved' && m.mine && <p className="muted">✓ {t.integrity}</p>}
            {revoked === m.id && <p className="muted" role="status">{t.revokeNote}</p>}
            {m.mine && !partnerView && editing?.id !== m.id && (
              <div className="actions">
                {m.state === 'failed' || (m.state === 'pending' && blobs.current.has(m.id))
                  ? <button className="ghost" onClick={() => void retry(m.id)} disabled={step !== 'idle'}>{t.retryUpload}</button> : null}
                {m.state === 'saved' && hasPartner && (m.visibility === 'personal'
                  ? <button className="ghost" onClick={() => void share(m.id)}>{t.shareBtn}</button>
                  : <button className="ghost" onClick={() => void revoke(m.id)}>{t.revoke}</button>)}
                <button className="link" onClick={() => setEditing({ id: m.id, title: m.title, note: m.note ?? '', version: m.version })}>{t.edit}</button>
                {confirmDel === m.id
                  ? <span className="row"><span className="muted">{t.deleteMemoryConfirm}</span><button className="link danger" onClick={() => void remove(m.id)}>{t.yes}</button><button className="link" onClick={() => setConfirmDel(null)}>{t.no}</button></span>
                  : <button className="link danger" onClick={() => setConfirmDel(m.id)}>{t.del}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </AppShell>
  );
}
