// Notifications sur le téléphone (Web Push, D-059). Respecte les réglages de chacun :
// « Nouveaux messages » et « Rappels » coupent l'envoi ; « Afficher le contenu sur l'écran verrouillé »
// décide si le texte apparaît ou seulement « Nouveau message de … ».
import type { Repo } from './ports.ts';
import type { PrefsService } from './prefs.service.ts';
import { billingMessage } from './billing.service.ts';

export type Notify = (toUserId: string, kind: Kind, fromUserId: string | null, text?: string, url?: string) => Promise<unknown>;
export interface PushSub { endpoint: string; p256dh: string; auth: string }
export interface PushRepo {
  upsert(userId: string, s: PushSub): Promise<void>;
  remove(userId: string, endpoint: string): Promise<void>;
  forUser(userId: string): Promise<(PushSub & { id: string })[]>;
  drop(id: string): Promise<void>;
  ok(id: string, at: Date): Promise<void>;
}
export type PushPayload = { title: string; body: string; url: string; tag: string; sticky?: boolean; badge?: number };
export interface PushSender { publicKey: string | null; /** Vrai si au moins un canal (Web Push ou appli native) peut envoyer. */ enabled?: boolean; send(s: PushSub, p: PushPayload): Promise<'ok' | 'gone' | 'error'> }
/** Appareil de l'appli native : jeton Firebase rangé comme « fcm:<jeton> » (D-087). */
export const FCM_PREFIX = 'fcm:';

export type Kind = 'message' | 'voice' | 'pulse' | 'cercle_message' | 'cercle_taken' | 'cercle_active' | 'daily' | 'date_soon' | 'date_today' | 'card' | 'task_due' | 'task_assigned' | 'task_done' | 'delete_request' | 'delete_accepted' | 'delete_declined' | 'messages_deleted' | 'billing';
const REMINDER_KINDS: readonly Kind[] = ['cercle_taken', 'cercle_active', 'daily', 'date_soon', 'date_today', 'task_due', 'task_assigned', 'task_done'];
const TASKS = {
  fr: { title: 'GUIGGOL · Tâche', due: (x: string) => `⏰ À faire maintenant : ${x}`, assigned: (n: string, x: string) => `${n} vous a confié une tâche : ${x}`, done: (n: string, x: string) => `✅ ${n} a terminé : ${x}` },
  en: { title: 'GUIGGOL · Task', due: (x: string) => `⏰ Due now: ${x}`, assigned: (n: string, x: string) => `${n} gave you a task: ${x}`, done: (n: string, x: string) => `✅ ${n} finished: ${x}` },
  zh: { title: 'GUIGGOL · 任务', due: (x: string) => `⏰ 现在该做：${x}`, assigned: (n: string, x: string) => `${n} 给你分配了任务：${x}`, done: (n: string, x: string) => `✅ ${n} 已完成：${x}` },
};
type DateInfo = { kind: string; label: string | null; self: boolean; years: number | null };
const MOODS = {
  fr: { love: 'Je t’aime', miss: 'Tu me manques', hug: 'Un câlin', happy: 'Je suis heureux·se', proud: 'Fier·e de toi', tired: 'Fatigué·e', sad: 'Pas le moral', sorry: 'Pardon', thanks: 'Merci', goodnight: 'Bonne nuit', birthday: 'Joyeux anniversaire 🎂', bday_thanks: 'Merci, j’ai bien aimé. Je t’aime ❤️' },
  en: { love: 'I love you', miss: 'I miss you', hug: 'A hug', happy: 'I’m happy', proud: 'Proud of you', tired: 'Tired', sad: 'Feeling low', sorry: 'Sorry', thanks: 'Thank you', goodnight: 'Good night', birthday: 'Happy birthday 🎂', bday_thanks: 'Thank you, I loved it. I love you ❤️' },
  zh: { love: '我爱你', miss: '想你了', hug: '抱抱', happy: '我很开心', proud: '为你骄傲', tired: '有点累', sad: '心情不好', sorry: '对不起', thanks: '谢谢你', goodnight: '晚安', birthday: '生日快乐 🎂', bday_thanks: '谢谢，我很喜欢。我爱你 ❤️' },
} as Record<string, Record<string, string>>;
const DATES = {
  fr: { today: (x: DateInfo) => x.kind === 'birthday' ? (x.self ? 'Joyeux anniversaire 🎂 !' : `C’est l’anniversaire de ${x.label} aujourd’hui 🎂`) : x.kind === 'together' ? `Joyeux anniversaire de couple 💞${x.years ? ` : ${x.years} an(s) ensemble` : ''}` : x.kind === 'wedding' ? `Joyeux anniversaire de mariage 💍${x.years ? ` (${x.years} an(s))` : ''}` : `Aujourd’hui : ${x.label}`,
        soon: (x: DateInfo) => x.kind === 'birthday' ? `Anniversaire de ${x.label} dans 7 jours 🎁` : x.kind === 'together' ? 'Votre anniversaire de couple dans 7 jours 💞' : x.kind === 'wedding' ? 'Votre anniversaire de mariage dans 7 jours 💍' : `${x.label} dans 7 jours`,
        daily: (n: string) => `${n} a répondu à la question du jour` },
  en: { today: (x: DateInfo) => x.kind === 'birthday' ? (x.self ? 'Happy birthday 🎂!' : `It’s ${x.label}’s birthday today 🎂`) : x.kind === 'together' ? `Happy couple anniversary 💞${x.years ? `: ${x.years} year(s) together` : ''}` : x.kind === 'wedding' ? `Happy wedding anniversary 💍${x.years ? ` (${x.years} year(s))` : ''}` : `Today: ${x.label}`,
        soon: (x: DateInfo) => x.kind === 'birthday' ? `${x.label}’s birthday in 7 days 🎁` : x.kind === 'together' ? 'Your couple anniversary in 7 days 💞' : x.kind === 'wedding' ? 'Your wedding anniversary in 7 days 💍' : `${x.label} in 7 days`,
        daily: (n: string) => `${n} answered today’s question` },
  zh: { today: (x: DateInfo) => x.kind === 'birthday' ? (x.self ? '生日快乐 🎂！' : `今天是 ${x.label} 的生日 🎂`) : x.kind === 'together' ? `恋爱纪念日快乐 💞${x.years ? `：在一起 ${x.years} 年` : ''}` : x.kind === 'wedding' ? `结婚纪念日快乐 💍${x.years ? `（${x.years} 年）` : ''}` : `今天：${x.label}`,
        soon: (x: DateInfo) => x.kind === 'birthday' ? `${x.label} 的生日还有 7 天 🎁` : x.kind === 'together' ? '恋爱纪念日还有 7 天 💞' : x.kind === 'wedding' ? '结婚纪念日还有 7 天 💍' : `${x.label} 还有 7 天`,
        daily: (n: string) => `${n} 回答了今日问题` },
};
const T = {
  fr: { message: (n: string) => `Nouveau message de ${n}`, voice: (n: string) => `${n} vous a envoyé un vocal 🎙️`, pulse: (n: string) => `${n} pense à toi 💛`, cercle: "Cercle d'échange", cercle_message: (n: string) => `Nouveau message de ${n}`, cercle_taken: () => 'Un couple a pris votre demande : acceptez l’échange.', cercle_active: () => 'Votre échange est ouvert : vous pouvez écrire.' },
  en: { message: (n: string) => `New message from ${n}`, voice: (n: string) => `${n} sent you a voice message 🎙️`, pulse: (n: string) => `${n} is thinking of you 💛`, cercle: 'Exchange Circle', cercle_message: (n: string) => `New message from ${n}`, cercle_taken: () => 'A couple took your request: accept the exchange.', cercle_active: () => 'Your exchange is open: you can write.' },
  zh: { message: (n: string) => `${n} 发来新消息`, voice: (n: string) => `${n} 给您发了语音 🎙️`, pulse: (n: string) => `${n} 在想你 💛`, cercle: '交流圈', cercle_message: (n: string) => `${n} 发来新消息`, cercle_taken: () => '有情侣接下了您的请求：请同意交流。', cercle_active: () => '您的交流已开启，可以开始写了。' },
};

export class PushService {
  constructor(private d: { repo: Repo; push: PushRepo; sender: PushSender; prefs: PrefsService; clock: { now(): Date }; unread?: (userId: string) => Promise<number> }) {}

  key() { return { publicKey: this.d.sender.publicKey }; }
  async subscribe(userId: string, s: PushSub) { await this.d.push.upsert(userId, s); return { ok: true }; }
  /** Appli Android/iOS : enregistre le jeton Firebase de cet appareil. */
  async subscribeNative(userId: string, token: string) { await this.d.push.upsert(userId, { endpoint: FCM_PREFIX + token, p256dh: '', auth: '' }); return { ok: true }; }
  async unsubscribe(userId: string, endpoint: string) { await this.d.push.remove(userId, endpoint); return { ok: true }; }

  /** Envoie à toutes les sessions d'un utilisateur ; ne fait jamais échouer l'action d'origine. */
  async notify(toUserId: string, kind: Kind, fromUserId: string | null, text?: string, url = '/accueil') {
    try {
      if (!this.d.sender.publicKey && !this.d.sender.enabled) return 0;
      const subs = await this.d.push.forUser(toUserId);
      if (!subs.length) return 0;
      const prefs = await this.d.prefs.get(toUserId);
      // Abonnement (rappel de fin, paiement validé ou refusé) : information du compte, toujours envoyée.
      if (kind !== 'billing' && (REMINDER_KINDS.includes(kind) ? !prefs.reminders : !prefs.messages)) return 0;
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
      else if (kind === 'messages_deleted') body = ({ fr: `${name} a supprimé ${text ?? ''} message(s) : touchez pour donner votre avis`, en: `${name} deleted ${text ?? ''} message(s): tap to respond`, zh: `${name} 删除了 ${text ?? ''} 条消息：点击回应` } as Record<string, string>)[u?.locale ?? 'fr'] ?? '';
      else if (kind === 'delete_request' || kind === 'delete_accepted' || kind === 'delete_declined') {
        const n = text ?? '';
        const D = { fr: { delete_request: `${name} demande votre accord pour supprimer ${n} de vos messages`, delete_accepted: `${name} a accepté : ${n} message(s) supprimé(s)`, delete_declined: `${name} a refusé la suppression de ses messages` },
          en: { delete_request: `${name} asks your agreement to delete ${n} of your messages`, delete_accepted: `${name} agreed: ${n} message(s) deleted`, delete_declined: `${name} declined to delete their messages` },
          zh: { delete_request: `${name} 请求您同意删除您的 ${n} 条消息`, delete_accepted: `${name} 已同意：已删除 ${n} 条消息`, delete_declined: `${name} 拒绝删除其消息` } } as Record<string, Record<string, string>>;
        body = (D[u?.locale ?? 'fr'] ?? D.fr!)[kind]!;
      }
      else if (kind === 'task_due' || kind === 'task_assigned' || kind === 'task_done') {
        const tt = TASKS[(u?.locale as keyof typeof TASKS) ?? 'fr'] ?? TASKS.fr; const x = (text ?? '').slice(0, 120);
        title = tt.title; body = kind === 'task_due' ? tt.due(x) : kind === 'task_assigned' ? tt.assigned(name, x) : tt.done(name, x);
      }
      else if (kind === 'billing') {
        let x: { code?: string; endsAt?: string }; try { x = JSON.parse(text ?? '{}') as typeof x; } catch { return 0; }
        const msg = billingMessage(u?.locale ?? 'fr', x.code ?? '', x.endsAt);
        if (!msg) return 0;
        title = msg.subject; body = msg.text;
      }
      else if (kind === 'card') body = ({ fr: `${name} vous a envoyé une carte souvenir 💌`, en: `${name} sent you a memory card 💌`, zh: `${name} 给您寄了一张回忆卡片 💌` } as Record<string, string>)[u?.locale ?? 'fr'] ?? `${name} 💌`;
      else if (kind === 'pulse') { const lc = (u?.locale as string) in MOODS ? u!.locale as string : 'fr'; const mood = text ? MOODS[lc]![text] : undefined; body = text === 'bday_thanks' && mood ? `🥰 ${name} : ${mood}` : mood ? `${t.pulse(name)} · ${mood}` : t.pulse(name); }
      else if (kind === 'daily' || kind === 'date_soon' || kind === 'date_today') {
        const dt = DATES[(u?.locale as keyof typeof DATES) ?? 'fr'] ?? DATES.fr;
        if (kind === 'daily') body = dt.daily(name);
        else { let x: DateInfo; try { x = JSON.parse(text ?? '{}') as DateInfo; } catch { return 0; } body = kind === 'date_today' ? dt.today(x) : dt.soon(x); }
      }
      else body = t[kind as 'cercle_taken' | 'cercle_active']();
      const payload: PushPayload = { title, body, url: kind === 'pulse' && text === 'birthday' ? '/accueil?anniversaire=1' : url, tag: cercle ? `cercle-${url}` : kind === 'pulse' ? 'pulse' : kind.startsWith('date') ? 'dates' : kind === 'daily' ? 'daily' : kind.startsWith('task') ? `task-${Date.now()}` : kind === 'billing' ? 'billing' : 'chat', ...(kind === 'task_due' ? { sticky: true } : {}) };
      // Chiffre de l'icône = messages réellement non lus (+1 pour cet avis s'il ne s'agit pas d'un message).
      try { if (this.d.unread) payload.badge = (await this.d.unread(toUserId)) + (kind === 'message' || kind === 'voice' ? 0 : 1); } catch { /* sans chiffre */ }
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

/** Un seul expéditeur pour les deux canaux : « fcm:… » part par Firebase, le reste par Web Push. */
export function combinedPushSender(web: PushSender, fcm: PushSender | null): PushSender {
  if (!fcm) return web;
  return {
    publicKey: web.publicKey, enabled: true,
    send: (s, p) => s.endpoint.startsWith(FCM_PREFIX) ? fcm.send(s, p) : web.publicKey ? web.send(s, p) : Promise.resolve('error' as const),
  };
}
