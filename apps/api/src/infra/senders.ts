// Envoi des codes : e-mail par Brevo (D-025), WhatsApp par la WhatsApp Business Platform (D-026). Aucun SMS.
// Uniquement `fetch` de Node : aucun paquet nécessaire.
import type { CodeSender, Locale, PasswordHasher } from '../app/ports.ts';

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
    // Coût réel facturé par Meta selon le pays ; valeur prudente configurable en attendant la facture.
    return { costMicros: Number(this.env.WHATSAPP_COST_MICROS ?? 30_000) };
  }
}

/** Développement seulement : affiche le code dans la console au lieu de l'envoyer. */
export class ConsoleSender implements CodeSender {
  async send(kind: 'email' | 'whatsapp', to: string, code: string) { console.log(`[dev] code ${kind} pour ${to} : ${code}`); return { costMicros: 0 }; }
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
