'use client';
// Profil : carte d'identité et entrée « Réglages » (D-048). Les réglages sont sur une page à part
// pour qu'on ne modifie rien sans le vouloir en ouvrant l'onglet.
import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { Avatar, AvatarPicker, signLabel } from '../../lib/avatar';
import { useTrial, trialText } from '../../lib/trial';
import { useI18n } from '../../lib/i18n';
import { useMe } from '../../lib/session';
import { AppShell, ErrorText } from '../../lib/ui';

const SHARE_URL = 'https://app.guiggol.com/inscription';

export default function Profil() {
  const { t } = useI18n();
  const { me, error, reload } = useMe();
  const [edit, setEdit] = useState<{ avatar: string | null; gender: 'male' | 'female' | null } | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Partage : feuille de partage du téléphone (toutes les messageries, e-mail…), sinon copie du lien.
  const share = async () => {
    const data = { title: 'GUIGGOL', text: t.shareText, url: SHARE_URL };
    try { if (navigator.share) { await navigator.share(data); return; } } catch { return; }
    try { await navigator.clipboard.writeText(`${t.shareText} ${SHARE_URL}`); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* sans effet */ }
  };
  const save = async () => { if (!edit) return; setSaveErr(null);
    try { await api('/account/look', { avatar: edit.avatar, ...(edit.gender ? { gender: edit.gender } : {}) }); setEdit(null); await reload(); }
    catch (x) { setSaveErr(x instanceof ApiError ? x.code : 'default'); } };
  const partner = me?.couple?.partner;
  const trial = useTrial(me);
  return (
    <AppShell>
      <header className="page-head"><h1>{t.tabProfile}</h1></header>
      <section className="card profile-id">
        <button type="button" className="avatar-edit" onClick={() => setEdit({ avatar: me?.avatar ?? null, gender: me?.gender ?? null })} aria-label={t.avatarChange}>
          <Avatar avatar={me?.avatar} gender={me?.gender} size={72} />
          <span className="avatar-pen" aria-hidden="true">✎</span>
        </button>
        <div>
          <strong className="profile-name">{me?.displayName ?? '…'}</strong>
          {me?.gender && <small className="muted">{me.gender === 'female' ? t.female : t.male}{me.avatar ? ` · ${me.avatar.startsWith('face-') ? t.avatarFaces : signLabel(t, me.avatar)}` : ''}</small>}
          {partner && <small className="muted">♥ {partner.displayName}</small>}
        </div>
      </section>
      <nav className="card menu-list" aria-label={t.tabProfile}>
        <Link href="/abonnement" className="menu-row">
          <span className="menu-emoji" aria-hidden="true">⭐</span>
          <span><strong>{t.subTitle}</strong><small className="muted">{t.subMenuHint}</small>
            {trial && <small className={`trial-warn${trial.over ? ' over' : ''}`}>⚠️ {trialText(t, trial)}</small>}</span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
        <Link href="/profil/reglages" className="menu-row">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          <span><strong>{t.settings}</strong><small className="muted">{t.settingsHint}</small></span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
      </nav>
      <section className="card share-card" aria-labelledby="share-title">
        <img className="share-qr" src="/qr-guiggol.svg" width={120} height={120} alt={t.shareQrAlt} />
        <div className="share-side">
          <strong id="share-title">{t.shareTitle}</strong>
          <small className="muted">{t.shareHint}</small>
          <button type="button" onClick={() => void share()}>📤 {t.shareAppBtn}</button>
          <div className="share-alt">
            <a className="btn ghost" href={`https://wa.me/?text=${encodeURIComponent(`${t.shareText} ${SHARE_URL}`)}`} target="_blank" rel="noopener noreferrer">💬 {t.shareChat}</a>
            <a className="btn ghost" href={`mailto:?subject=${encodeURIComponent('GUIGGOL')}&body=${encodeURIComponent(`${t.shareText}\n${SHARE_URL}`)}`}>✉️ {t.email}</a>
          </div>
          {copied && <small className="ok">✓ {t.shareCopied}</small>}
        </div>
      </section>
      {edit && <div className="sheet-backdrop" onClick={() => setEdit(null)}>
        <div className="card sheet clear-sheet" role="dialog" aria-modal="true" aria-labelledby="av-title" onClick={e => e.stopPropagation()}>
          <h2 id="av-title">{t.avatarChange}</h2>
          <fieldset className="gender">
            <legend>{t.gender}</legend>
            <label className={`gender-opt${edit.gender === 'female' ? ' on' : ''}`}><input type="radio" name="g" checked={edit.gender === 'female'} onChange={() => setEdit({ ...edit, gender: 'female' })} />{t.female}</label>
            <label className={`gender-opt${edit.gender === 'male' ? ' on' : ''}`}><input type="radio" name="g" checked={edit.gender === 'male'} onChange={() => setEdit({ ...edit, gender: 'male' })} />{t.male}</label>
          </fieldset>
          <AvatarPicker value={edit.avatar} onChange={v => setEdit({ ...edit, avatar: v })} gender={edit.gender} suggested={null} t={t} />
          <ErrorText code={saveErr} />
          <div className="row"><button type="button" className="link" onClick={() => setEdit(null)}>{t.cancel}</button><button type="button" onClick={() => void save()}>{t.avatarSave}</button></div>
        </div>
      </div>}
      <ErrorText code={error} />
    </AppShell>
  );
}
