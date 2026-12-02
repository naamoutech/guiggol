// Appli Android/iOS (D-087) : la coque native (Capacitor, apps/mobile) charge app.guiggol.com et injecte un pont
// window.Capacitor. Ce fichier est le seul endroit qui parle à ce pont ; dans un navigateur, tout reste inactif.
// Aucun paquet Capacitor n'est ajouté à l'interface web : on appelle les modules natifs exposés par la coque.

type Handle = { remove(): Promise<void> | void };
interface CapBridge {
  isNativePlatform?(): boolean;
  getPlatform?(): string;
  Plugins?: Record<string, Record<string, (...a: never[]) => unknown> | undefined>;
}
const bridge = (): CapBridge | null => (typeof window === 'undefined' ? null : ((window as unknown as { Capacitor?: CapBridge }).Capacitor ?? null));

/** Vrai seulement dans l'appli installée depuis Google Play ou l'App Store. */
export function isNativeApp(): boolean { return bridge()?.isNativePlatform?.() === true; }
export function nativePlatform(): 'android' | 'ios' | null {
  const p = isNativeApp() ? bridge()?.getPlatform?.() : null;
  return p === 'android' || p === 'ios' ? p : null;
}

function plugin<T>(name: string): T | null {
  if (!isNativeApp()) return null;
  return (bridge()?.Plugins?.[name] as unknown as T) ?? null;
}

interface AppPlugin {
  exitApp(): Promise<void>;
  getLaunchUrl(): Promise<{ url?: string } | undefined>;
  addListener(ev: 'appUrlOpen', cb: (e: { url: string }) => void): Promise<Handle> | Handle;
}
interface BrowserPlugin { open(o: { url: string; presentationStyle?: 'popover' | 'fullscreen' }): Promise<void>; close(): Promise<void> }
interface SharePlugin { share(o: { title?: string; text?: string; url?: string; dialogTitle?: string }): Promise<unknown> }
export interface PushPlugin {
  checkPermissions(): Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  requestPermissions(): Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  register(): Promise<void>;
  unregister?(): Promise<void>;
  createChannel?(c: { id: string; name: string; description?: string; importance?: number; visibility?: number; sound?: string; vibration?: boolean }): Promise<void>;
  removeAllDeliveredNotifications?(): Promise<void>;
  addListener(ev: 'registration', cb: (t: { value: string }) => void): Promise<Handle> | Handle;
  addListener(ev: 'registrationError', cb: (e: { error: string }) => void): Promise<Handle> | Handle;
  addListener(ev: 'pushNotificationActionPerformed', cb: (a: { notification: { data?: Record<string, string> } }) => void): Promise<Handle> | Handle;
}

export const nativeApp = () => plugin<AppPlugin>('App');
export const nativeBrowser = () => plugin<BrowserPlugin>('Browser');
export const nativePush = () => plugin<PushPlugin>('PushNotifications');

/** « Quitter » : ferme vraiment l'appli native (Android). Faux dans un navigateur ou sur iPhone (le système s'en charge). */
export function exitNativeApp(): boolean {
  const app = nativeApp();
  if (!app || nativePlatform() !== 'android') return false;
  void app.exitApp().catch(() => undefined);
  return true;
}

/**
 * Partage : feuille de partage du téléphone. Dans l'appli native, la vue web n'a pas navigator.share :
 * on passe par le module natif. Renvoie false si rien n'est disponible (l'appelant copie alors le lien).
 */
export async function shareSheet(data: { title: string; text: string; url: string }): Promise<boolean> {
  const sh = plugin<SharePlugin>('Share');
  if (sh) { try { await sh.share({ ...data, dialogTitle: data.title }); } catch { /* annulé */ } return true; }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') { try { await navigator.share(data); } catch { /* annulé */ } return true; }
  return false;
}
export function canShare(): boolean {
  return !!plugin<SharePlugin>('Share') || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
}

/** Lien de retour de la connexion externe : com.guiggol.app://auth?h=… ou ?error=… */
export function parseAuthReturn(url: string): { h: string } | { error: string } | null {
  if (!url.startsWith('com.guiggol.app://auth')) return null;
  const q = new URLSearchParams(url.split('?')[1] ?? '');
  const h = q.get('h'); if (h) return { h };
  const error = q.get('error');
  return { error: error && /^[a-z_]{1,40}$/.test(error) ? error : 'provider' };
}
