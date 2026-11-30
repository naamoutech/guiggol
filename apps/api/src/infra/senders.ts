// Envoi des codes : e-mail par Brevo (D-025), WhatsApp par la WhatsApp Business Platform (D-026). Aucun SMS.
// Uniquement `fetch` de Node : aucun paquet nécessaire.
import type { CodeSender, Locale, PasswordHasher, NoticeKind } from '../app/ports.ts';

const NOTICE: Record<NoticeKind, Record<Locale, { subject: string; text: string }>> = {
  password_changed: {
    fr: { subject: 'Votre mot de passe GUIGGOL a été changé', text: "Le mot de passe de votre compte GUIGGOL vient d'être changé et vos appareils ont été déconnectés.\nSi ce n'est pas vous, écrivez tout de suite à support@guiggol.com." },
    en: { subject: 'Your GUIGGOL password was changed', text: 'The password of your GUIGGOL account was just changed and your devices were signed out.\nIf this was not you, write to support@guiggol.com right away.' },
    zh: { subject: '您的 GUIGGOL 密码已更改', text: '您的 GUIGGOL 账户密码刚刚已更改，所有设备均已退出登录。\n如果不是您本人操作，请立即发送邮件至 support@guiggol.com。' },
  },
  channel_changed: {
    fr: { subject: 'Votre e-mail ou numéro GUIGGOL a été changé', text: "L'adresse e-mail ou le numéro de téléphone de votre compte GUIGGOL vient d'être changé.\nSi ce n'est pas vous, écrivez tout de suite à support@guiggol.com." },
    en: { subject: 'Your GUIGGOL email or phone number was changed', text: 'The email address or phone number of your GUIGGOL account was just changed.\nIf this was not you, write to support@guiggol.com right away.' },
    zh: { subject: '您的 GUIGGOL 邮箱或手机号已更改', text: '您的 GUIGGOL 账户的邮箱地址或手机号码刚刚已更改。\n如果不是您本人操作，请立即发送邮件至 support@guiggol.com。' },
  },
};

/** Pour les journaux : jamais la valeur complète d'un e-mail ou d'un numéro (B-14). */
export function maskForLog(to: string): string {
  return to.includes('@') ? `${to.slice(0, 1)}***@${to.split('@')[1]}` : `${to.slice(0, 4)}…${to.slice(-2)}`;
}

const SUBJECT: Record<Locale, string> = { fr: 'Votre code GUIGGOL', en: 'Your GUIGGOL code', zh: '您的 GUIGGOL 验证码' };
const BODY: Record<Locale, (c: string) => string> = {
  fr: c => `Votre code GUIGGOL : ${c}\nIl expire dans 10 minutes. Ne le communiquez à personne, même à l'équipe GUIGGOL.`,
  en: c => `Your GUIGGOL code: ${c}\nIt expires in 10 minutes. Never share it, not even with the GUIGGOL team.`,
  zh: c => `您的 GUIGGOL 验证码：${c}\n10 分钟内有效。请勿告诉任何人，包括 GUIGGOL 团队。`,
};
const WA_LANG: Record<Locale, string> = { fr: 'fr', en: 'en_US', zh: 'zh_CN' };

export class ProviderSender implements CodeSender {
  constructor(private env: NodeJS.ProcessEnv, private http: typeof fetch = fetch) {}
  async send(kind: 'email' | 'whatsapp', to: string, code: string, locale: Locale) {
    if (kind === 'email') {
      const r = await this.http('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': this.env.EMAIL_PROVIDER_API_KEY ?? '', 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: this.env.EMAIL_FROM ?? 'no-reply@mail.guiggol.com', name: 'GUIGGOL' }, to: [{ email: to }], subject: SUBJECT[locale], textContent: BODY[locale](code) }),
      });
      if (!r.ok) throw new Error(`Brevo ${r.status}`);
      return { costMicros: 0 };
    }
    // Modèle « authentification » approuvé par Meta : le code dans le corps et dans le bouton « Copier le code ».
    const r = await this.http(`https://graph.facebook.com/v21.0/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST', headers: { authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN ?? ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template',
        template: { name: this.env.WHATSAPP_OTP_TEMPLATE ?? 'guiggol_code', language: { code: WA_LANG[locale] }, components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ] },
      }),
    });
    if (!r.ok) throw new Error(`WhatsApp ${r.status}`);
    return { costMicros: Number(this.env.WHATSAPP_COST_MICROS ?? 30_000) };
  }

  async notice(kind: 'email' | 'whatsapp', to: string, notice: NoticeKind, locale: Locale) {
    const n = NOTICE[notice][locale];
    if (kind === 'email') {
      const r = await this.http('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': this.env.EMAIL_PROVIDER_API_KEY ?? '', 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: this.env.EMAIL_FROM ?? 'no-reply@mail.guiggol.com', name: 'GUIGGOL' }, to: [{ email: to }], subject: n.subject, textContent: n.text }),
      });
      if (!r.ok) throw new Error(`Brevo ${r.status}`);
      return { costMicros: 0 };
    }
    // Modèle « utilitaire » à faire approuver par Meta (nom : WHATSAPP_NOTICE_TEMPLATE, un par avis).
    const r = await this.http(`https://graph.facebook.com/v21.0/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST', headers: { authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN ?? ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template',
        template: { name: `${this.env.WHATSAPP_NOTICE_TEMPLATE ?? 'guiggol'}_${notice}`, language: { code: WA_LANG[locale] } } }),
    });
    if (!r.ok) throw new Error(`WhatsApp ${r.status}`);
    // Coût réel facturé par Meta selon le pays ; valeur prudente configurable en attendant la facture.
    return { costMicros: Number(this.env.WHATSAPP_COST_MICROS ?? 30_000) };
  }
}

/** Développement seulement : affiche le code dans la console au lieu de l'envoyer. */
export class ConsoleSender implements CodeSender {
  async send(kind: 'email' | 'whatsapp', to: string, code: string) { console.log(`[dev] code ${kind} pour ${maskForLog(to)} : ${code}`); return { costMicros: 0 }; }
  async notice(kind: 'email' | 'whatsapp', to: string, notice: NoticeKind) { console.log(`[dev] avis ${notice} (${kind}) pour ${maskForLog(to)}`); return { costMicros: 0 }; }
}

/**
 * Argon2id par le paquet `argon2` (paramètres OWASP : 19 Mio, 2 passes). Sans ce paquet, le serveur refuse
 * de démarrer, sauf en développement avec GUIGGOL_DEV_INSECURE_HASH=1 (hachage de test, jamais en production).
 */
export async function loadHasher(env: NodeJS.ProcessEnv): Promise<PasswordHasher> {
  try {
    const name = 'argon2';
    const a = await import(name) as { hash(p: string, o: object): Promise<string>; verify(h: string, p: string): Promise<boolean>; argon2id: number };
    return { hash: pw => a.hash(pw, { type: a.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }), verify: (h, pw) => a.verify(h, pw).catch(() => false) };
  } catch {
    if (env.NODE_ENV === 'production' || env.GUIGGOL_DEV_INSECURE_HASH !== '1') throw new Error('Paquet argon2 absent : lancez « npm install argon2 » (ou GUIGGOL_DEV_INSECURE_HASH=1 en développement).');
    const { fakeHasher } = await import('../app/memory.ts');
    console.warn('[dev] ATTENTION : hachage de test, ne jamais utiliser en production.');
    return fakeHasher;
  }
}
