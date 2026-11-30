'use client';
// Textes de l'interface en français, anglais et chinois simplifié (D-027). Les textes déjà validés
// viennent de packages/shared/src/i18n ; on n'ajoute ici que ceux des nouveaux écrans.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import fr from '../../../packages/shared/src/i18n/fr.json';
import en from '../../../packages/shared/src/i18n/en.json';
import zh from '../../../packages/shared/src/i18n/zh.json';

export type Locale = 'fr' | 'en' | 'zh';

const web = {
  fr: {
    hook: 'Faites-lui sentir votre présence.', name: 'Votre prénom', identifier: 'E-mail ou numéro WhatsApp', country: 'Pays', guinea: 'Guinée', france: 'France',
    create: 'Créer mon compte', haveAccount: "J'ai déjà un compte", noAccount: 'Créer un compte', login: 'Se connecter', code: 'Code à 6 chiffres', confirm: 'Valider',
    resend: 'Renvoyer un code', hello: 'Bonjour', logout: 'Se déconnecter', noCouple: "Vous n'avez pas encore d'espace couple.", createCouple: 'Créer notre espace couple',
    since: 'Ensemble depuis (facultatif)', waitingPartner: 'En attente de votre partenaire.', invite: 'Créer un lien d’invitation', copy: 'Copier le lien', copied: 'Lien copié',
    share: 'Partager', linkValid: 'Lien valable 7 jours, pour une seule personne.', with: 'Avec', certify: 'Certifiez votre profil avant le', certified: 'Profil certifié',
    certifyLocked: 'Délai dépassé : certifiez votre profil pour écrire ou rejoindre un couple. Tout reste lisible.', joining: 'Vous rejoignez un espace couple…',
    joinNeedsAccount: 'Créez votre compte ou connectez-vous pour accepter l’invitation.', devices: 'Appareils connectés', thisDevice: 'cet appareil', disconnect: 'Déconnecter',
    loading: 'Chargement…', back: 'Retour',
  },
  en: {
    hook: 'Let them feel your presence.', name: 'Your first name', identifier: 'Email or WhatsApp number', country: 'Country', guinea: 'Guinea', france: 'France',
    create: 'Create my account', haveAccount: 'I already have an account', noAccount: 'Create an account', login: 'Log in', code: '6-digit code', confirm: 'Confirm',
    resend: 'Send a new code', hello: 'Hello', logout: 'Log out', noCouple: "You don't have a couple space yet.", createCouple: 'Create our couple space',
    since: 'Together since (optional)', waitingPartner: 'Waiting for your partner.', invite: 'Create an invitation link', copy: 'Copy link', copied: 'Link copied',
    share: 'Share', linkValid: 'Link valid for 7 days, for one person only.', with: 'With', certify: 'Verify your profile before', certified: 'Verified profile',
    certifyLocked: 'Deadline passed: verify your profile to write or join a couple. Everything stays readable.', joining: 'Joining a couple space…',
    joinNeedsAccount: 'Create your account or log in to accept the invitation.', devices: 'Signed-in devices', thisDevice: 'this device', disconnect: 'Sign out',
    loading: 'Loading…', back: 'Back',
  },
  zh: {
    hook: '让 TA 感受到你的存在。', name: '您的名字', identifier: '电子邮箱或 WhatsApp 号码', country: '国家', guinea: '几内亚', france: '法国',
    create: '创建账户', haveAccount: '我已有账户', noAccount: '创建账户', login: '登录', code: '6 位验证码', confirm: '确认',
    resend: '重新发送验证码', hello: '你好', logout: '退出登录', noCouple: '您还没有情侣空间。', createCouple: '创建我们的情侣空间',
    since: '在一起的日期（可选）', waitingPartner: '正在等待您的伴侣。', invite: '创建邀请链接', copy: '复制链接', copied: '链接已复制',
    share: '分享', linkValid: '链接 7 天内有效，仅限一人使用。', with: '与', certify: '请在此日期前认证您的资料：', certified: '资料已认证',
    certifyLocked: '已超过期限：认证资料后才能发消息或加入情侣空间。所有内容仍可查看。', joining: '正在加入情侣空间…',
    joinNeedsAccount: '请创建账户或登录以接受邀请。', devices: '已登录的设备', thisDevice: '本设备', disconnect: '退出',
    loading: '加载中…', back: '返回',
  },
} as const;

/** Codes d'erreur de l'API → message affiché. */
const errors: Record<Locale, Record<string, string>> = {
  fr: {
    wrong_code: fr.auth.codeWrong, code_expired: fr.auth.codeExpired, expired: fr.auth.codeExpired, too_many_attempts: fr.auth.codeTooManyAttempts, no_active_code: fr.auth.codeExpired,
    must_be_adult: fr.auth.adultOnly, terms_required: 'Acceptez les conditions pour continuer.', invalid_email: 'Adresse e-mail invalide.', invalid_phone: 'Numéro invalide.',
    weak_password: 'Mot de passe : 8 caractères minimum.', invalid_credentials: 'Identifiant ou mot de passe incorrect.', rate_limited: 'Trop de tentatives. Réessayez plus tard.',
    resend_too_soon: 'Patientez une minute avant de redemander un code.', whatsapp_budget_reached: fr.auth.channelUnavailable, account_suspended: 'Ce compte est suspendu.',
    certification_required: 'Certifiez votre profil pour continuer.', couple_full: 'Cet espace couple est déjà complet.', already_in_couple: 'Vous êtes déjà dans un espace couple.',
    invitation_expired: fr.couple.inviteExpired, invitation_used: 'Cette invitation a déjà été utilisée.', invitation_own_invitation: 'Vous ne pouvez pas accepter votre propre invitation.',
    network: fr.network.offline, default: 'Une erreur est survenue. Réessayez.',
  },
  en: {
    wrong_code: en.auth.codeWrong, code_expired: en.auth.codeExpired, expired: en.auth.codeExpired, too_many_attempts: en.auth.codeTooManyAttempts, no_active_code: en.auth.codeExpired,
    must_be_adult: en.auth.adultOnly, terms_required: 'Accept the terms to continue.', invalid_email: 'Invalid email address.', invalid_phone: 'Invalid number.',
    weak_password: 'Password: at least 8 characters.', invalid_credentials: 'Incorrect login or password.', rate_limited: 'Too many attempts. Try again later.',
    resend_too_soon: 'Wait a minute before asking for a new code.', whatsapp_budget_reached: en.auth.channelUnavailable, account_suspended: 'This account is suspended.',
    certification_required: 'Verify your profile to continue.', couple_full: 'This couple space is already full.', already_in_couple: 'You are already in a couple space.',
    invitation_expired: en.couple.inviteExpired, invitation_used: 'This invitation has already been used.', invitation_own_invitation: 'You cannot accept your own invitation.',
    network: en.network.offline, default: 'Something went wrong. Please try again.',
  },
  zh: {
    wrong_code: zh.auth.codeWrong, code_expired: zh.auth.codeExpired, expired: zh.auth.codeExpired, too_many_attempts: zh.auth.codeTooManyAttempts, no_active_code: zh.auth.codeExpired,
    must_be_adult: zh.auth.adultOnly, terms_required: '请接受条款后继续。', invalid_email: '电子邮箱无效。', invalid_phone: '号码无效。',
    weak_password: '密码至少 8 个字符。', invalid_credentials: '账号或密码错误。', rate_limited: '尝试次数过多，请稍后再试。',
    resend_too_soon: '请等待一分钟后再重新获取验证码。', whatsapp_budget_reached: zh.auth.channelUnavailable, account_suspended: '该账户已被暂停。',
    certification_required: '请先认证您的资料。', couple_full: '该情侣空间已满。', already_in_couple: '您已在一个情侣空间中。',
    invitation_expired: zh.couple.inviteExpired, invitation_used: '该邀请已被使用。', invitation_own_invitation: '您不能接受自己的邀请。',
    network: zh.network.offline, default: '出现错误，请重试。',
  },
};

const shared = { fr, en, zh };
type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (typeof web)['fr']; s: typeof fr; err: (code: string) => string };
const I18n = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('fr');
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem('guiggol.locale'); } catch { /* stockage indisponible */ }
    const nav = navigator.language.slice(0, 2);
    const l = (saved ?? (nav === 'en' || nav === 'zh' ? nav : 'fr')) as Locale;
    setLocaleState(l); document.documentElement.lang = l === 'zh' ? 'zh-Hans' : l;
  }, []);
  const setLocale = (l: Locale) => { setLocaleState(l); document.documentElement.lang = l === 'zh' ? 'zh-Hans' : l; try { localStorage.setItem('guiggol.locale', l); } catch { /* ignoré */ } };
  const value: Ctx = { locale, setLocale, t: web[locale] as (typeof web)['fr'], s: shared[locale] as typeof fr, err: c => errors[locale][c.replace(/^invitation_unknown$/, 'invitation_expired').replace(/^invitation_already_in_couple$/, 'already_in_couple').replace(/^already_used$/, 'code_expired')] ?? errors[locale].default! };
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}
export function useI18n() { const c = useContext(I18n); if (!c) throw new Error('I18nProvider manquant'); return c; }
