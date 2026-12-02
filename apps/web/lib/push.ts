// Notifications sur le téléphone : Web Push dans le navigateur (D-059), Firebase dans l'appli Android/iOS (D-087).
import { api } from './api';
import { isNativeApp, nativePlatform, nativePush } from './native';

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function b64ToBytes(b64: string) {
  const s = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

// ----- Appli native -----
const NATIVE_TOKEN = 'guiggol.nativePushToken';
const NATIVE_OFF = 'guiggol.nativePushOff'; // l'utilisateur a coupé les notifications dans l'appli
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignoré */ } },
};

/** Firebase n'est présent que dans les versions de l'appli compilées avec google-services.json : la coque l'annonce
 *  dans son identifiant de navigateur (« GuiggolPush »). Sans lui, demander un jeton ferait planter l'appli. */
const nativePushBuilt = () => typeof navigator !== 'undefined' && navigator.userAgent.includes('GuiggolPush');

let nativeReady: Promise<void> | null = null;
let tokenWaiters: ((t: string | null) => void)[] = [];
/** Écouteurs posés une seule fois : jeton reçu → envoyé au serveur ; toucher une notification → bonne page. */
export function initNativePush(navigate: (url: string) => void) {
  const p = nativePush();
  if (!p || nativeReady) return;
  nativeReady = (async () => {
    await p.addListener('registration', async t => {
      store.set(NATIVE_TOKEN, t.value);
      tokenWaiters.forEach(w => w(t.value)); tokenWaiters = [];
      if (store.get(NATIVE_OFF) !== '1') await api('/push/native', { token: t.value, platform: nativePlatform() ?? 'android' }).catch(() => undefined);
    });
    await p.addListener('registrationError', () => { tokenWaiters.forEach(w => w(null)); tokenWaiters = []; });
    await p.addListener('pushNotificationActionPerformed', a => {
      const url = a.notification.data?.url;
      if (url && url.startsWith('/') && !url.startsWith('//')) navigate(url);
    });
    // Canaux Android : messages et rappels (son, vibration) ; « urgent » pour les tâches à faire maintenant.
    await p.createChannel?.({ id: 'guiggol_default', name: 'GUIGGOL', importance: 4, visibility: 0, vibration: true }).catch(() => undefined);
    await p.createChannel?.({ id: 'guiggol_urgent', name: 'GUIGGOL · Rappels', importance: 5, visibility: 0, vibration: true }).catch(() => undefined);
  })().catch(() => undefined);
}

async function nativeState(): Promise<PushState> {
  const p = nativePush(); if (!p || !nativePushBuilt()) return 'unsupported';
  const { receive } = await p.checkPermissions();
  if (receive === 'denied') return 'denied';
  return receive === 'granted' && store.get(NATIVE_OFF) !== '1' && store.get(NATIVE_TOKEN) ? 'on' : 'off';
}
async function nativeEnable(): Promise<PushState> {
  const p = nativePush(); if (!p || !nativePushBuilt()) return 'unsupported';
  let { receive } = await p.checkPermissions();
  if (receive !== 'granted') receive = (await p.requestPermissions()).receive;
  if (receive !== 'granted') return receive === 'denied' ? 'denied' : 'off';
  store.del(NATIVE_OFF);
  await nativeReady;
  const got = new Promise<string | null>(ok => { tokenWaiters.push(ok); setTimeout(() => ok(store.get(NATIVE_TOKEN)), 8000); });
  await p.register(); // le jeton arrive par l'écouteur « registration », qui l'envoie au serveur
  const token = await got;
  if (!token) return 'unsupported'; // Firebase non configuré dans cette version de l'appli
  await api('/push/native', { token, platform: nativePlatform() ?? 'android' });
  return 'on';
}
async function nativeForget() {
  const token = store.get(NATIVE_TOKEN);
  if (token) await api('/push/unsubscribe', { endpoint: `fcm:${token}` }).catch(() => undefined);
}

// ----- Commun -----
export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isNativeApp()) return nativeState();
  if (isIos() && !standalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Demande l'accord (une seule fois) puis abonne cet appareil. */
export async function enablePush(): Promise<PushState> {
  if (isNativeApp()) return nativeEnable();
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
  if (isNativeApp()) { await nativeForget(); store.set(NATIVE_OFF, '1'); return 'off'; }
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined); await sub.unsubscribe(); }
  return 'off';
}

/** Renouvelle silencieusement l'abonnement déjà autorisé (nouvelle connexion, autre compte). */
export async function refreshPush() {
  try { if (await pushState() === 'on' || (isNativeApp() && store.get(NATIVE_OFF) !== '1' && (await nativePush()?.checkPermissions())?.receive === 'granted')) await enablePush(); } catch { /* sans effet */ }
}

/** À la déconnexion : cet appareil cesse de recevoir les notifications de ce compte (l'accord du téléphone reste). */
export async function forgetPushForAccount() {
  if (isNativeApp()) { await nativeForget(); return; }
  try { const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (sub) await api('/push/unsubscribe', { endpoint: sub.endpoint }); } catch { /* sans effet */ }
}
