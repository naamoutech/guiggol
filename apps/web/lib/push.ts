// Notifications sur le téléphone (D-059) : abonnement Web Push de cet appareil.
import { api } from './api';

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function b64ToBytes(b64: string) {
  const s = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIos() && !standalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Demande l'accord (une seule fois) puis abonne cet appareil. */
export async function enablePush(): Promise<PushState> {
  const st = await pushState();
  if (st === 'unsupported' || st === 'needs-install' || st === 'denied') return st;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const { publicKey } = await api<{ publicKey: string | null }>('/push/key');
  if (!publicKey) return 'unsupported';
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api('/push/subscribe', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined); await sub.unsubscribe(); }
  return 'off';
}

/** Renouvelle silencieusement l'abonnement déjà autorisé (nouvelle connexion, autre compte). */
export async function refreshPush() {
  try { if (await pushState() === 'on') await enablePush(); } catch { /* sans effet */ }
}

/** À la déconnexion : cet appareil cesse de recevoir les notifications de ce compte (l'accord du navigateur reste). */
export async function forgetPushForAccount() {
  try { const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (sub) await api('/push/unsubscribe', { endpoint: sub.endpoint }); } catch { /* sans effet */ }
}
