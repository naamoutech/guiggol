// Notifications (Phase 4, B-31) : préférences par catégorie, plages silencieuses, aperçu discret par défaut
// (le contenu du message n'apparaît jamais sur l'écran verrouillé sauf si l'utilisateur l'a demandé).
import type { DataRepo, Locale } from './ports.ts';

export type NotifKind = 'messages' | 'reminders' | 'news';

const TEXT: Record<Locale, { title: string; generic: Record<NotifKind, string> }> = {
  fr: { title: 'GUIGGOL', generic: { messages: 'Nouveau message de votre partenaire', reminders: 'Un rappel vous attend', news: 'Du nouveau sur GUIGGOL' } },
  en: { title: 'GUIGGOL', generic: { messages: 'New message from your partner', reminders: 'You have a reminder', news: "What's new on GUIGGOL" } },
  zh: { title: 'GUIGGOL', generic: { messages: '伴侣发来新消息', reminders: '您有一条提醒', news: 'GUIGGOL 有新动态' } },
};

/** Heure locale de l'utilisateur à partir d'un décalage en minutes (fuseau enregistré dans le profil). */
const localHour = (now: Date, offsetMinutes: number) => new Date(now.getTime() + offsetMinutes * 60_000).getUTCHours();

export function inQuietHours(now: Date, offsetMinutes: number, quiet: { start: number; end: number } | null): boolean {
  if (!quiet) return false;
  const h = localHour(now, offsetMinutes);
  return quiet.start <= quiet.end ? h >= quiet.start && h < quiet.end : h >= quiet.start || h < quiet.end;
}

export class NotificationService {
  constructor(private data: DataRepo) {}

  async build(recipientId: string, kind: NotifKind, locale: Locale, opts: { now: Date; offsetMinutes: number; quiet: { start: number; end: number } | null; preview?: string }) {
    const p = await this.data.prefs(recipientId);
    if (!p[kind]) return { send: false as const, reason: 'category_off' };
    if (kind !== 'messages' && inQuietHours(opts.now, opts.offsetMinutes, opts.quiet)) return { send: false as const, reason: 'quiet_hours' };
    const t = TEXT[locale];
    const body = kind === 'messages' && p.previews && opts.preview ? opts.preview.slice(0, 80) : t.generic[kind];
    // Pendant les heures calmes, un message part quand même mais sans son ni vibration.
    return { send: true as const, title: t.title, body, silent: inQuietHours(opts.now, opts.offsetMinutes, opts.quiet) };
  }
}
