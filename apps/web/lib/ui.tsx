'use client';
// Composants communs : en-tête public, coque de l'appli (navigation basse ou latérale), bandeau réseau,
// états de synchronisation, messages d'erreur.
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from './i18n';
import { api } from './api';
import { ThemeButton } from './theme-button';

/** Écrans avant connexion : marque, devise, et lien pour changer de langue (seul endroit où c'est possible, D-029). */
export function Header() {
  const { s, t } = useI18n();
  return (
    <header className="pub-head">
      <Link className="lang-link" href="/langue">{t.langName} · {t.changeLang}</Link>
      <Mark />
      <p className="brand">GUIGGOL</p>
      <p className="tagline">{s.brand.tagline}</p>
    </header>
  );
}

export function Mark({ size = 56 }: { size?: number }) {
  return <img className="mark" src="/icons/icon-192.png" width={size} height={size} alt="" aria-hidden="true" />;
}

export function ErrorText({ code }: { code: string | null }) {
  const { err } = useI18n();
  return code ? <p className="error" role="alert">{err(code)}</p> : null;
}

/** État du réseau : navigator.onLine + événements. Ne promet jamais une connexion qui n'existe pas. */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/** Bandeau d'état réseau (B-06) : « Hors ligne », puis « Connexion rétablie » quelques secondes. */
export function NetworkBanner() {
  const { t } = useI18n(); const online = useOnline();
  const [back, setBack] = useState(false); const [wasOff, setWasOff] = useState(false);
  useEffect(() => {
    if (!online) { setWasOff(true); setBack(false); return; }
    if (wasOff) { setBack(true); const id = setTimeout(() => { setBack(false); setWasOff(false); }, 3000); return () => clearTimeout(id); }
  }, [online, wasOff]);
  if (online && !back) return null;
  return <div className={`net ${online ? 'net-on' : 'net-off'}`} role="status" aria-live="polite">{online ? t.online : t.offline}</div>;
}

/** Les 7 états de synchronisation (cahier des charges §4) : toujours icône + libellé, jamais la couleur seule. */
export type SyncState = 'local' | 'pending' | 'sent' | 'delivered' | 'saved' | 'failed' | 'conflict';
const ICON: Record<SyncState, string> = { local: '◌', pending: '⏳', sent: '✓', delivered: '✓✓', saved: '☁︎✓', failed: '⚠', conflict: '⇄' };
export function SyncBadge({ state }: { state: SyncState }) {
  const { s } = useI18n();
  return <span className={`sync sync-${state}`}><span aria-hidden="true">{ICON[state]}</span> {s.sync[state]}</span>;
}

const HomeIcon = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /></svg>;
const ChatIcon = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 5.5h16v10H9l-5 4v-14Z" strokeLinejoin="round" /></svg>;
const CercleIcon = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M2.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M10.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" /></svg>;
const TaskIcon = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="m7.5 9 1.6 1.6L12 7.7M7.5 15l1.6 1.6L12 13.7M14 9.5h3M14 15.5h3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const UserIcon = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>;

/** Nombre de messages non lus, vérifié toutes les 20 secondes quand l'écran est visible (sauf sur l'écran Messages). */
function useUnread(onMessages: boolean) {
  const [n, setN] = useState(0);
  // Pastille de l'icône (D-085) : appli ouverte et visible → les notifications affichées sont retirées
  // et le chiffre de l'icône est remis au nombre réel de messages non lus (rien s'il n'y en a pas).
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      void navigator.serviceWorker?.getRegistration().then(r => r?.getNotifications().then(list => list.forEach(x => x.close()))).catch(() => undefined);
      api<{ unread: number }>('/messages/unread').then(r => {
        const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
        const v = onMessages ? 0 : r.unread;
        if (v > 0) void nav.setAppBadge?.(v).catch(() => undefined); else void nav.clearAppBadge?.().catch(() => undefined);
      }, () => undefined);
    };
    sync(); document.addEventListener('visibilitychange', sync);
    const id = setInterval(sync, 30000);
    return () => { document.removeEventListener('visibilitychange', sync); clearInterval(id); };
  }, [onMessages]);
  useEffect(() => {
    if (onMessages) { setN(0); return; }
    let alive = true;
    const tick = () => { if (document.visibilityState === 'visible' && navigator.onLine) api<{ unread: number }>('/messages/unread').then(r => { if (alive) setN(r.unread); }, () => undefined); };
    tick(); const id = setInterval(tick, 20000);
    document.addEventListener('visibilitychange', tick);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [onMessages]);
  return n;
}

/** Confirmation avant de quitter (D-076) : sur un écran principal, le bouton Retour du téléphone
 *  ouvre « Quitter GUIGGOL ? » au lieu de fermer l'appli ; « Quitter » ferme vraiment. */
let leavingApp = false; // partagé entre les pages : la sortie continue même quand la page change en remontant l'historique
let leaveTimer: ReturnType<typeof setTimeout> | null = null;
/** Une page web ne peut pas se fermer elle-même au-delà de sa première page : on remonte tout l'historique de
 *  l'appli ; arrivé au début, on essaie window.close() puis, si le téléphone l'interdit, le prochain Retour ferme l'appli. */
function useExitGuard(onRoot: boolean) {
  const [open, setOpen] = useState(false);
  const [lastStep, setLastStep] = useState(false);
  useEffect(() => {
    const step = () => {
      if (leaveTimer) clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => { // plus de retour possible : on est au début de l'historique
        try { window.close(); } catch { /* interdit */ }
        setTimeout(() => { if (!document.hidden) { setLastStep(true); setTimeout(() => { setLastStep(false); leavingApp = false; }, 6000); } }, 300);
      }, 450);
      history.back();
    };
    if (leavingApp) { step(); return; }
    if (!onRoot) return;
    if (!(history.state && history.state.guiggolGuard)) history.pushState({ ...(history.state ?? {}), guiggolGuard: true }, '');
    const onPop = () => {
      if (leavingApp) { step(); return; }
      setOpen(true);
      history.pushState({ ...(history.state ?? {}), guiggolGuard: true }, '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [onRoot]);
  return {
    open, lastStep,
    stay: () => setOpen(false),
    leave: () => { leavingApp = true; setOpen(false); try { window.close(); } catch { /* fenêtre non ouverte par script */ } history.back(); },
  };
}

/** Coque de l'appli connectée (B-04) : navigation basse sur téléphone, rail latéral à partir de 900 px. */
export function AppShell({ children, variant }: { children: ReactNode; variant?: 'chat' }) {
  const { t } = useI18n(); const path = usePathname();
  // Menu (D-083) : intitulés complets (« Mon accueil »…) ; version courte sur les téléphones étroits pour tenir sur une ligne.
  const tabs = [
    { href: '/accueil', label: t.navHome, short: t.tabHome, icon: <HomeIcon /> },
    { href: '/messages', label: t.navChat, short: t.navShortChat, icon: <ChatIcon /> },
    { href: '/taches', label: t.navTasks, short: t.tabTasks, icon: <TaskIcon /> },
    { href: '/cercle', label: t.navCercle, short: t.navShortCercle, icon: <CercleIcon /> },
    { href: '/profil', label: t.navProfile, short: t.tabProfile, icon: <UserIcon /> },
  ];
  const unread = useUnread(path === '/messages');
  const quit = useExitGuard(tabs.some(x => x.href === path));
  return (
    <div className={`shell${variant === 'chat' ? ' shell-chat' : ''}`}>
      <NetworkBanner />
      <nav className="tabs" aria-label={t.mainNav}>
        <span className="rail-brand" aria-hidden="true"><img src="/icons/icon-192.png" alt="" width={40} height={40} /> GUIGGOL</span>
        {tabs.map(x => <Link key={x.href} href={x.href} className="tab" aria-current={path === x.href || path.startsWith(x.href + '/') ? 'page' : undefined}>
          <span className="tab-icon">{x.icon}{x.href === '/messages' && unread > 0 && <span className="badge" aria-label={t.unreadBadge.replace('{n}', String(unread))}>{unread > 9 ? '9+' : unread}</span>}</span>
          <span className="lab-long">{x.label}</span><span className="lab-short" aria-hidden="true">{x.short}</span></Link>)}
      </nav>
      <ThemeButton className="shell-theme" />
      <main className={variant === 'chat' ? 'chat-main' : 'app-main'}>{children}</main>
      {quit.lastStep && <p className="exit-toast" role="status">{t.exitLastStep}</p>}
      {quit.open && <div className="sheet-backdrop" onClick={quit.stay}>
        <div className="card sheet exit-sheet" role="alertdialog" aria-modal="true" aria-labelledby="exit-title" onClick={e => e.stopPropagation()}>
          <h2 id="exit-title">{t.exitTitle}</h2>
          <p className="muted">{t.exitText}</p>
          <div className="row"><button type="button" onClick={quit.stay}>{t.exitStay}</button><button type="button" className="ghost" onClick={quit.leave}>{t.exitLeave}</button></div>
        </div>
      </div>}
    </div>
  );
}

/** Écrans publics (avant connexion). */
export function PublicPage({ children }: { children: ReactNode }) {
  return <><NetworkBanner /><main className="pub-main">{children}</main></>;
}
