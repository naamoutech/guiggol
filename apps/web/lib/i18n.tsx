'use client';
// Textes de l'interface en français, anglais et chinois simplifié (D-027). Les textes déjà validés
// viennent de packages/shared/src/i18n ; on n'ajoute ici que ceux des nouveaux écrans.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import fr from '../../../packages/shared/src/i18n/fr.json';
import en from '../../../packages/shared/src/i18n/en.json';
import zh from '../../../packages/shared/src/i18n/zh.json';
import { web, type Locale, type WebTexts } from './texts';
export type { Locale };

/** Codes d'erreur de l'API → message affiché. */
const errors: Record<Locale, Record<string, string>> = {
  fr: {
    wrong_code: fr.auth.codeWrong, code_expired: fr.auth.codeExpired, expired: fr.auth.codeExpired, too_many_attempts: fr.auth.codeTooManyAttempts, no_active_code: fr.auth.codeExpired,
    must_be_adult: fr.auth.adultOnly, terms_required: 'Acceptez les conditions pour continuer.', invalid_email: 'Adresse e-mail invalide.', invalid_phone: 'Numéro invalide.',
    weak_password: 'Mot de passe : 8 caractères minimum.', invalid_credentials: 'Identifiant ou mot de passe incorrect.', rate_limited: 'Trop de tentatives. Réessayez plus tard.',
    resend_too_soon: 'Patientez une minute avant de redemander un code.', whatsapp_budget_reached: fr.auth.channelUnavailable, whatsapp_disabled: 'Pour l’instant, utilisez une adresse e-mail.', no_partner: 'Votre partenaire n’a pas encore rejoint votre espace.', invalid_body: 'Message vide ou trop long (4 000 caractères au plus).', mic_denied: 'Autorisez le micro dans votre navigateur pour envoyer un vocal.', mic_missing: 'Aucun micro trouvé sur cet appareil.', cercle_taken: 'Ce créneau vient d’être pris par un autre couple.', cercle_pending: 'L’échange attend encore des accords.', cercle_closed: "Le Cercle est fermé : vous devez l’accepter tous les deux.", cercle_banned: "Vous n’avez plus accès au Cercle.", cercle_no_contact: "Pas de numéro, d’e-mail ni de lien dans le Cercle : prénoms seulement.", cercle_too_many: "Trois demandes ouvertes au plus.", cercle_unavailable: "Ce couple n’est plus disponible.", cercle_group_closed: "Cet échange est fermé.", cercle_couple_closed: "Un des couples a fermé le Cercle.", cercle_banned_member: "Un membre n’a plus accès au Cercle.", cercle_too_few: "Il faut au moins deux couples.", cercle_no_full_couple: "Il faut au moins un couple complet.", already_decided: "Déjà traité.", own_message: "C’est votre propre message.", invalid_intro: "Écrivez 1 à 280 caractères.", voice_failed: 'Le vocal n’a pas pu partir. Réessayez.', voice_too_big: 'Vocal trop long.', account_suspended: 'Ce compte est suspendu.',
    certification_required: 'Certifiez votre profil pour continuer.', couple_full: 'Cet espace couple est déjà complet.', already_in_couple: 'Vous êtes déjà dans un espace couple.',
    invitation_expired: fr.couple.inviteExpired, invitation_used: 'Cette invitation a déjà été utilisée.', invitation_own_invitation: 'Vous ne pouvez pas accepter votre propre invitation.',
    same_channel: 'C’est déjà votre e-mail ou votre numéro actuel.', channel_taken: 'Cette adresse ou ce numéro est déjà utilisé par un autre compte.',
    unauthenticated: 'Votre session a expiré. Reconnectez-vous.',
    state: 'La connexion a expiré. Recommencez.', cancelled: 'Connexion annulée.', provider: 'La connexion avec ce service a échoué. Réessayez ou utilisez votre e-mail.',
    email_in_use: 'Cette adresse a déjà un compte GUIGGOL : connectez-vous avec votre mot de passe.', oauth_expired: 'La connexion a expiré. Recommencez.', oauth_already_linked: 'Ce compte est déjà relié à GUIGGOL.',
    not_saved_yet: 'La photo n’est pas encore sauvegardée. Patientez ou réessayez l’envoi.', integrity_check_failed: 'La photo est arrivée abîmée. Réessayez l’envoi.', location_metadata: 'Cette photo contient encore une position GPS : elle a été refusée.', unsupported_type: 'Format de photo non pris en charge (JPEG, PNG ou WebP).', too_large: 'Photo trop lourde (15 Mo maximum).', quota_exceeded: 'Espace de stockage plein. Supprimez des photos pour en ajouter.', owner_has_no_couple: 'Créez votre espace couple pour pouvoir partager.', conflict: 'Ce souvenir a été modifié sur un autre appareil. Rechargez pour voir la dernière version.', confirmation_mismatch: 'Le mot de confirmation ne correspond pas.', recent_login_required: 'Reconnectez-vous, puis recommencez dans les 15 minutes.', upload_missing: 'La photo n’est pas arrivée. Réessayez l’envoi.', no_couple: 'Vous n’avez pas d’espace couple.', not_found: 'Ce contenu n’existe plus ou ne vous est pas accessible.', invalid_title: 'Donnez un titre au souvenir.',
    payment_pending: 'Une déclaration est déjà en cours de vérification pour votre couple.', transaction_used: 'Ce numéro de transaction a déjà été utilisé.', method_unavailable: 'Ce moyen de paiement n’est pas disponible pour le moment.', amount_too_low: 'Montant insuffisant au taux saisi (tolérance de 2 %).', invalid_transactionRef: 'Numéro de transaction invalide (lettres, chiffres, points ou tirets).', invalid_amount: 'Montant invalide.', invalid_senderPhone: 'Numéro invalide : indiquez-le avec l’indicatif, par exemple +224 6XX XX XX XX.', invalid_months: 'Nombre de mois invalide.', invalid_purchase: 'Achat introuvable sur Google Play.', purchase_inactive: 'Cet abonnement Google Play n’est plus actif.', purchase_other_account: 'Cet achat appartient à un autre compte GUIGGOL.', purchase_used: 'Cet achat est déjà utilisé par un autre couple.', forbidden: 'Accès réservé à l’équipe.', invalid_rate: 'Saisissez le taux du jour.', invalid_reason: 'Indiquez le motif du refus.', cannot_approve_own_payment: 'Vous ne pouvez pas valider votre propre paiement.', invalid_productId: 'Produit inconnu.', pay_failed: 'Le paiement n’a pas abouti. Réessayez.',
    network: fr.network.offline, default: 'Une erreur est survenue. Réessayez.',
  },
  en: {
    wrong_code: en.auth.codeWrong, code_expired: en.auth.codeExpired, expired: en.auth.codeExpired, too_many_attempts: en.auth.codeTooManyAttempts, no_active_code: en.auth.codeExpired,
    must_be_adult: en.auth.adultOnly, terms_required: 'Accept the terms to continue.', invalid_email: 'Invalid email address.', invalid_phone: 'Invalid number.',
    weak_password: 'Password: at least 8 characters.', invalid_credentials: 'Incorrect login or password.', rate_limited: 'Too many attempts. Try again later.',
    resend_too_soon: 'Wait a minute before asking for a new code.', whatsapp_budget_reached: en.auth.channelUnavailable, whatsapp_disabled: 'For now, please use an email address.', no_partner: 'Your partner has not joined your space yet.', invalid_body: 'Empty or too long message (4,000 characters max).', mic_denied: 'Allow the microphone in your browser to send a voice message.', mic_missing: 'No microphone found on this device.', cercle_taken: 'This slot was just taken by another couple.', cercle_pending: 'The exchange is still waiting for agreements.', cercle_closed: "The Circle is closed: you both need to accept it.", cercle_banned: "You no longer have access to the Circle.", cercle_no_contact: "No phone number, email or link in the Circle: first names only.", cercle_too_many: "Three open requests at most.", cercle_unavailable: "This couple is no longer available.", cercle_group_closed: "This exchange is closed.", cercle_couple_closed: "One of the couples closed the Circle.", cercle_banned_member: "A member no longer has access to the Circle.", cercle_too_few: "At least two couples are needed.", cercle_no_full_couple: "At least one complete couple is needed.", already_decided: "Already handled.", own_message: "This is your own message.", invalid_intro: "Write 1 to 280 characters.", voice_failed: 'The voice message could not be sent. Try again.', voice_too_big: 'Voice message too long.', account_suspended: 'This account is suspended.',
    certification_required: 'Verify your profile to continue.', couple_full: 'This couple space is already full.', already_in_couple: 'You are already in a couple space.',
    invitation_expired: en.couple.inviteExpired, invitation_used: 'This invitation has already been used.', invitation_own_invitation: 'You cannot accept your own invitation.',
    same_channel: 'This is already your current email or number.', channel_taken: 'This address or number is already used by another account.',
    unauthenticated: 'Your session has expired. Please log in again.',
    state: 'The sign-in expired. Please start again.', cancelled: 'Sign-in cancelled.', provider: 'Signing in with this service failed. Try again or use your email.',
    email_in_use: 'This address already has a GUIGGOL account: log in with your password.', oauth_expired: 'The sign-in expired. Please start again.', oauth_already_linked: 'This account is already linked to GUIGGOL.',
    not_saved_yet: 'The photo is not saved yet. Wait or retry the upload.', integrity_check_failed: 'The photo arrived damaged. Retry the upload.', location_metadata: 'This photo still contains a GPS location: it was rejected.', unsupported_type: 'Unsupported photo format (JPEG, PNG or WebP).', too_large: 'Photo too large (15 MB maximum).', quota_exceeded: 'Storage is full. Delete photos to add new ones.', owner_has_no_couple: 'Create your couple space to be able to share.', conflict: 'This memory was changed on another device. Reload to see the latest version.', confirmation_mismatch: 'The confirmation word does not match.', recent_login_required: 'Log in again, then try again within 15 minutes.', upload_missing: 'The photo did not arrive. Retry the upload.', no_couple: 'You do not have a couple space.', not_found: 'This content no longer exists or is not available to you.', invalid_title: 'Give the memory a title.',
    payment_pending: 'A declaration is already being checked for your couple.', transaction_used: 'This transaction number has already been used.', method_unavailable: 'This payment method is not available right now.', amount_too_low: 'Amount too low at the rate entered (2% tolerance).', invalid_transactionRef: 'Invalid transaction number (letters, digits, dots or dashes).', invalid_amount: 'Invalid amount.', invalid_senderPhone: 'Invalid number: include the country code, for example +224 6XX XX XX XX.', invalid_months: 'Invalid number of months.', invalid_purchase: 'Purchase not found on Google Play.', purchase_inactive: 'This Google Play subscription is no longer active.', purchase_other_account: 'This purchase belongs to another GUIGGOL account.', purchase_used: 'This purchase is already used by another couple.', forbidden: 'Team access only.', invalid_rate: 'Enter today’s rate.', invalid_reason: 'Give the reason for rejection.', cannot_approve_own_payment: 'You cannot approve your own payment.', invalid_productId: 'Unknown product.', pay_failed: 'The payment did not go through. Try again.',
    network: en.network.offline, default: 'Something went wrong. Please try again.',
  },
  zh: {
    wrong_code: zh.auth.codeWrong, code_expired: zh.auth.codeExpired, expired: zh.auth.codeExpired, too_many_attempts: zh.auth.codeTooManyAttempts, no_active_code: zh.auth.codeExpired,
    must_be_adult: zh.auth.adultOnly, terms_required: '请接受条款后继续。', invalid_email: '电子邮箱无效。', invalid_phone: '号码无效。',
    weak_password: '密码至少 8 个字符。', invalid_credentials: '账号或密码错误。', rate_limited: '尝试次数过多，请稍后再试。',
    resend_too_soon: '请等待一分钟后再重新获取验证码。', whatsapp_budget_reached: zh.auth.channelUnavailable, whatsapp_disabled: '目前请使用电子邮箱。', no_partner: '您的伴侣尚未加入空间。', invalid_body: '消息为空或过长（最多 4000 个字符）。', mic_denied: '请在浏览器中允许使用麦克风以发送语音。', mic_missing: '此设备上未找到麦克风。', cercle_taken: '这个名额刚被另一对情侣接下。', cercle_pending: '交流仍在等待同意。', cercle_closed: "交流圈已关闭：需要你们双方都同意。", cercle_banned: "您已无法使用交流圈。", cercle_no_contact: "交流圈中不能出现电话、邮箱或链接：仅限名字。", cercle_too_many: "最多三个进行中的请求。", cercle_unavailable: "这对情侣已不可用。", cercle_group_closed: "此交流已关闭。", cercle_couple_closed: "其中一对情侣关闭了交流圈。", cercle_banned_member: "有成员已无法使用交流圈。", cercle_too_few: "至少需要两对情侣。", cercle_no_full_couple: "至少需要一对完整的情侣。", already_decided: "已处理。", own_message: "这是您自己的消息。", invalid_intro: "请输入 1 到 280 个字符。", voice_failed: '语音未能发送，请重试。', voice_too_big: '语音过长。', account_suspended: '该账户已被暂停。',
    certification_required: '请先认证您的资料。', couple_full: '该情侣空间已满。', already_in_couple: '您已在一个情侣空间中。',
    invitation_expired: zh.couple.inviteExpired, invitation_used: '该邀请已被使用。', invitation_own_invitation: '您不能接受自己的邀请。',
    same_channel: '这已经是您当前的邮箱或号码。', channel_taken: '该邮箱或号码已被其他账户使用。',
    unauthenticated: '登录已过期，请重新登录。',
    state: '登录已过期，请重新开始。', cancelled: '已取消登录。', provider: '使用该服务登录失败。请重试或使用电子邮箱。',
    email_in_use: '该邮箱已有 GUIGGOL 账户：请使用密码登录。', oauth_expired: '登录已过期，请重新开始。', oauth_already_linked: '该账户已与 GUIGGOL 关联。',
    not_saved_yet: '照片尚未保存。请稍候或重新上传。', integrity_check_failed: '照片在传输中损坏，请重新上传。', location_metadata: '这张照片仍包含 GPS 位置信息，已被拒绝。', unsupported_type: '不支持的照片格式（JPEG、PNG 或 WebP）。', too_large: '照片过大（最大 15 MB）。', quota_exceeded: '存储空间已满。请删除部分照片后再添加。', owner_has_no_couple: '请先创建情侣空间，才能分享。', conflict: '这条回忆已在另一台设备上修改。请刷新查看最新版本。', confirmation_mismatch: '确认词不一致。', recent_login_required: '请重新登录，并在 15 分钟内重试。', upload_missing: '照片未送达，请重新上传。', no_couple: '您还没有情侣空间。', not_found: '该内容已不存在或您无权查看。', invalid_title: '请为回忆添加标题。',
    payment_pending: '您的情侣账户已有一笔付款信息正在核实中。', transaction_used: '该交易编号已被使用。', method_unavailable: '该付款方式目前不可用。', amount_too_low: '按所填汇率金额不足（允许 2% 误差）。', invalid_transactionRef: '交易编号无效（仅限字母、数字、点或短横线）。', invalid_amount: '金额无效。', invalid_senderPhone: '号码无效：请带上国家区号，例如 +224 6XX XX XX XX。', invalid_months: '月数无效。', invalid_purchase: '在 Google Play 上找不到该购买记录。', purchase_inactive: '该 Google Play 订阅已失效。', purchase_other_account: '该购买属于另一个 GUIGGOL 账户。', purchase_used: '该购买已被另一对情侣使用。', forbidden: '仅限团队访问。', invalid_rate: '请输入当日汇率。', invalid_reason: '请填写拒绝原因。', cannot_approve_own_payment: '您不能审核自己的付款。', invalid_productId: '未知商品。', pay_failed: '付款未成功，请重试。',
    network: zh.network.offline, default: '出现错误，请重试。',
  },
};

const shared = { fr, en, zh };
const KEY = 'guiggol.locale';
/** Langue choisie au premier lancement (D-029) ; null tant que la personne n'a pas choisi. */
export function savedLocale(): Locale | null {
  try { const v = localStorage.getItem(KEY); return v === 'fr' || v === 'en' || v === 'zh' ? v : null; } catch { return null; }
}
type Ctx = { locale: Locale; chosen: boolean | null; setLocale: (l: Locale) => void; t: WebTexts; s: typeof fr; err: (code: string) => string };
const I18n = createContext<Ctx | null>(null);
const htmlLang = (l: Locale) => (l === 'zh' ? 'zh-Hans' : l);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('fr');
  const [chosen, setChosen] = useState<boolean | null>(null); // null : pas encore lu (premier rendu)
  useEffect(() => {
    const saved = savedLocale();
    if (saved) { setLocaleState(saved); document.documentElement.lang = htmlLang(saved); }
    setChosen(!!saved);
  }, []);
  const setLocale = (l: Locale) => { setLocaleState(l); setChosen(true); document.documentElement.lang = htmlLang(l); try { localStorage.setItem(KEY, l); } catch { /* ignoré */ } };
  const alias = (c: string) => c.replace(/^invitation_unknown$/, 'invitation_expired').replace(/^invitation_already_in_couple$/, 'already_in_couple').replace(/^already_used$/, 'code_expired');
  const value: Ctx = { locale, chosen, setLocale, t: web[locale], s: shared[locale] as typeof fr, err: c => errors[locale][alias(c)] ?? errors[locale].default! };
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}
export function useI18n() { const c = useContext(I18n); if (!c) throw new Error('I18nProvider manquant'); return c; }
