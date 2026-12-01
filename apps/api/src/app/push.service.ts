// Notifications sur le téléphone (Web Push, D-059). Respecte les réglages de chacun :
// « Nouveaux messages » et « Rappels » coupent l'envoi ; « Afficher le contenu sur l'écran verrouillé »
// décide si le texte apparaît ou seulement « Nouveau message de … ».
import type { Repo } from './ports.ts';
import type { PrefsService } from './prefs.service.ts';

export type Notify = (toUserId: string, kind: Kind, fromUserId: string | null, text?: string, url?: string) => Promise<unknown>;
export interface PushSub { endpoint: string; p256dh: string; auth: string }
export interface PushRepo {
  upsert(userId: string, s: PushSub): Promise<void>;
  remove(userId: string, endpoint: string): Promise<void>;
  forUser(userId: string): Promise<(PushSub & { id: string })[]>;
  drop(id: string): Promise<void>;
  ok(id: string, at: Date): Promise<void>;
}
export type PushPayload = { title: string; body: string; url: string; tag: string };
export interface PushSender { publicKey: string | null; send(s: PushSub, p: PushPayload): Promise<'ok' | 'gone' | 'error'> }

export type Kind = 'message' | 'voice' | 'pulse' | 'cercle_message' | 'cercle_taken' | 'cercle_active';
const T = {
  fr: { message: (n: string) => `Nouveau message de ${n}`, voice: (n: string) => `${n} vous a envoyé un vocal 🎙️`, pulse: (n: string) => `${n} pense à toi 💛`, cercle: "Cercle d'échange", cercle_message: (n: string) => `Nouveau message de ${n}`, cercle_taken: () => 'Un couple a pris votre demande : acceptez l’échange.', cercle_active: () => 'Votre échange est ouvert : vous pouvez écrire.' },
  en: { message: (n: string) => `New message from ${n}`, voice: (n: string) => `${n} sent you a voice message 🎙️`, pulse: (n: string) => `${n} is thinking of you 💛`, cercle: 'Exchange Circle', cercle_message: (n: string) => `New message from ${n}`, cercle_taken: () => 'A couple took your request: accept the exchange.', cercle_active: () => 'Your exchange is open: you can write.' },
  zh: { message: (n: string) => `${n} 发来新消息`, voice: (n: string) => `${n} 给您发了语音 🎙️`, pulse: (n: string) => `${n} 在想你 💛`, cercle: '交流圈', cercle_message: (n: string) => `${n} 发来新消息`, cercle_taken: () => '有情侣接下了您的请求：请同意交流。', cercle_active: () => '您的交流已开启，可以开始写了。' },
};

export class PushService {
  constructor(private d: { repo: Repo; push: PushRepo; sender: PushSender; prefs: PrefsService; clock: { now(): Date } }) {}

  key() { return { publicKey: this.d.sender.publicKey }; }
  async subscribe(userId: string, s: PushSub) { await this.d.push.upsert(userId, s); return { ok: true }; }
  async unsubscribe(userId: string, endpoint: string) { await this.d.push.remove(userId, endpoint); return { ok: true }; }

  /** Envoie à toutes les sessions d'un utilisateur ; ne fait jamais échouer l'action d'origine. */
  async notify(toUserId: string, kind: Kind, fromUserId: string | null, text?: string, url = '/accueil') {
    try {
      if (!this.d.sender.publicKey) return 0;
      const subs = await this.d.push.forUser(toUserId);
      if (!subs.length) return 0;
      const prefs = await this.d.prefs.get(toUserId);
      if (kind === 'cercle_taken' || kind === 'cercle_active' ? !prefs.reminders : !prefs.messages) return 0;
      const u = await this.d.repo.getUser(toUserId);
      const t = T[(u?.locale as keyof typeof T) ?? 'fr'] ?? T.fr;
      const from = fromUserId ? (await this.d.repo.getUser(fromUserId))?.displayName ?? '' : '';
      const name = from.trim().split(/\s+/)[0] ?? '';
      const cercle = kind.startsWith('cercle');
      let title = cercle ? t.cercle : 'GUIGGOL', body: string;
      if (kind === 'message' || kind === 'cercle_message') {
        if (prefs.lockPreview && text) { title = cercle ? `${t.cercle} · ${name}` : name; body = text.length > 140 ? `${text.slice(0, 139)}…` : text; }
        else body = t[kind](name);
      } else if (kind === 'voice') body = t.voice(name);
      else if (kind === 'pulse') body = t.pulse(name);
      else body = t[kind]();
      const payload: PushPayload = { title, body, url, tag: cercle ? `cercle-${url}` : kind === 'pulse' ? 'pulse' : 'chat' };
      let sent = 0;
      for (const s of subs) {
        const r = await this.d.sender.send(s, payload);
        if (r === 'ok') { sent++; await this.d.push.ok(s.id, this.d.clock.now()); }
        else if (r === 'gone') await this.d.push.drop(s.id);
      }
      return sent;
    } catch { return 0; }
  }
}

/** Expéditeur réel (clés VAPID dans l'environnement) ; sans clés, rien n'est envoyé. */
export async function webPushSender(env: NodeJS.ProcessEnv): Promise<PushSender> {
  const pub = env.VAPID_PUBLIC_KEY, priv = env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return { publicKey: null, send: async () => 'error' };
  const wp = (await import('web-push')).default;
  wp.setVapidDetails(env.VAPID_SUBJECT || 'mailto:support@guiggol.com', pub, priv);
  return {
    publicKey: pub,
    async send(s, p) {
      try { await wp.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(p), { TTL: 86400, urgency: 'high' }); return 'ok'; }
      catch (e) { const code = (e as { statusCode?: number }).statusCode; return code === 404 || code === 410 ? 'gone' : 'error'; }
    },
  };
}
