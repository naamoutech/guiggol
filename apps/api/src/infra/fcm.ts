// Notifications de l'appli Android/iOS (D-087) : Firebase Cloud Messaging, API HTTP v1, sans dépendance.
// Compte de service Google (JSON) dans FCM_SERVICE_ACCOUNT (texte JSON ou base64). Sans lui, rien n'est envoyé.
import crypto from 'node:crypto';
import { FCM_PREFIX, type PushPayload, type PushSender } from '../app/push.service.ts';
import { signRs256 } from '../core/jwt.ts';

interface ServiceAccount { project_id: string; client_email: string; private_key: string; private_key_id?: string | undefined }

export function readServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const txt = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const j = JSON.parse(txt) as Partial<ServiceAccount>;
    return j.project_id && j.client_email && j.private_key ? { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, '\n'), private_key_id: j.private_key_id } : null;
  } catch { return null; }
}

/** Message FCM : titre/texte, page à ouvrir, regroupement (tag) et chiffre de l'icône. */
export function fcmMessage(token: string, p: PushPayload) {
  const data: Record<string, string> = { url: p.url, tag: p.tag };
  return {
    token,
    notification: { title: p.title, body: p.body },
    data,
    android: {
      priority: 'HIGH', ttl: '86400s', collapse_key: p.tag,
      notification: { tag: p.tag, channel_id: p.sticky ? 'guiggol_urgent' : 'guiggol_default', icon: 'ic_stat_guiggol', color: '#E0478A', ...(typeof p.badge === 'number' ? { notification_count: p.badge } : {}), ...(p.sticky ? { sticky: true } : {}) },
    },
    apns: { headers: { 'apns-priority': '10', 'apns-collapse-id': p.tag.slice(0, 64) }, payload: { aps: { sound: 'default', 'thread-id': p.tag, ...(typeof p.badge === 'number' ? { badge: p.badge } : {}) } } },
  };
}

export function fcmSender(sa: ServiceAccount, opts: { http?: typeof fetch; now?: () => Date } = {}): PushSender {
  const http = opts.http ?? fetch, now = opts.now ?? (() => new Date());
  const key = crypto.createPrivateKey(sa.private_key);
  let cached: { token: string; exp: number } | null = null;
  const accessToken = async () => {
    const t = Math.floor(now().getTime() / 1000);
    if (cached && cached.exp - 60 > t) return cached.token;
    const assertion = signRs256({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 }, sa.private_key_id ?? 'k', key);
    const r = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    if (!r.ok) throw new Error(`jeton FCM ${r.status}`);
    const j = await r.json() as { access_token: string; expires_in?: number };
    cached = { token: j.access_token, exp: t + (j.expires_in ?? 3600) };
    return cached.token;
  };
  return {
    publicKey: null, enabled: true,
    async send(s, p) {
      if (!s.endpoint.startsWith(FCM_PREFIX)) return 'error';
      try {
        const r = await http(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
          method: 'POST', headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: fcmMessage(s.endpoint.slice(FCM_PREFIX.length), p) }),
        });
        if (r.ok) return 'ok';
        if (r.status === 401) cached = null;
        const err = await r.json().catch(() => ({})) as { error?: { status?: string; details?: { errorCode?: string }[] } };
        const code = err.error?.details?.find(d => d.errorCode)?.errorCode ?? err.error?.status;
        // Appli désinstallée ou jeton remplacé : on oublie cet appareil.
        return r.status === 404 || code === 'UNREGISTERED' || (r.status === 400 && code === 'INVALID_ARGUMENT') ? 'gone' : 'error';
      } catch { return 'error'; }
    },
  };
}
