'use client';
// Questions fréquentes (Profil › Réglages › Questions fréquentes, D-049).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { AppShell } from '../../lib/ui';
import { isNativeApp } from '../../lib/native';

const FAQ = {
  fr: [
    ['Qui peut voir mes messages et mes souvenirs ?', 'Seulement votre partenaire, et seulement ce que vous partagez. Un souvenir est personnel par défaut. Les messages restent entre vous deux.'],
    ['Comment inviter mon ou ma partenaire ?', "À l'accueil, créez votre espace couple puis partagez le lien d'invitation. Il est valable 7 jours, pour une seule personne."],
    ['Comment envoyer un message vocal ?', "Dans Messages, laissez le champ vide : le bouton rond devient un micro. Touchez-le pour enregistrer (2 minutes au plus), puis touchez l'avion pour envoyer."],
    ["Comment changer l'apparence ?", "Touchez le bouton d'apparence (en haut des pages ou dans Réglages) pour passer d'une ambiance à l'autre."],
    ['Puis-je utiliser GUIGGOL sans connexion ?', "Oui : vos messages partent dès que le réseau revient. Une connexion est nécessaire pour s'inscrire et pour recevoir les nouveautés."],
    ['Comment récupérer ou supprimer mes données ?', 'Dans Réglages › Confidentialité : « Exporter mes données » télécharge un fichier ; « Supprimer mon compte » efface tout après 30 jours.'],
    ['Combien coûte GUIGGOL ?', "GUIGGOL Pro coûte 4,99 $ par mois pour le couple, partout dans le monde : l'un paie, les deux en profitent. Les 10 premiers jours sont gratuits et un rappel arrive 3 jours avant la fin. Tout se passe dans Profil › Notre abonnement."],
    ['Comment payer ?', "Sur le site : par carte bancaire (renouvellement chaque mois, résiliable à tout moment) ou par Orange Money (vous envoyez le paiement, déclarez le numéro de transaction, et nous activons le forfait après vérification, en général dans la journée)."],
  ],
  en: [
    ['Who can see my messages and memories?', 'Only your partner, and only what you share. A memory is personal by default. Messages stay between the two of you.'],
    ['How do I invite my partner?', 'On Home, create your couple space and share the invitation link. It is valid for 7 days, for one person.'],
    ['How do I send a voice message?', 'In Messages, leave the field empty: the round button becomes a microphone. Tap it to record (2 minutes max), then tap the plane to send.'],
    ['How do I change the look?', 'Tap the appearance button (at the top of pages or in Settings) to switch between moods.'],
    ['Can I use GUIGGOL offline?', 'Yes: your messages are sent as soon as the network is back. A connection is needed to sign up and to receive new messages.'],
    ['How do I get or delete my data?', 'In Settings › Privacy: “Export my data” downloads a file; “Delete my account” erases everything after 30 days.'],
    ['How much does GUIGGOL cost?', 'GUIGGOL Pro costs $4.99 a month for the couple, worldwide: one pays, both enjoy it. The first 10 days are free and a reminder comes 3 days before the end. Everything is in Profile › Our subscription.'],
    ['How do I pay?', 'On the website: by bank card (renews every month, cancel anytime) or with Orange Money (you send the payment, declare the transaction number, and we activate the plan after checking, usually within the day).'],
  ],
  zh: [
    ['谁能看到我的消息和回忆？', '只有您的伴侣，而且只能看到您分享的内容。回忆默认是私人的。消息只在你们两人之间。'],
    ['如何邀请我的伴侣？', '在首页创建情侣空间，然后分享邀请链接。链接 7 天内有效，仅限一人使用。'],
    ['如何发送语音消息？', '在消息页面保持输入框为空：圆形按钮会变成麦克风。点击开始录音（最长 2 分钟），再点击纸飞机发送。'],
    ['如何更改外观？', '点击外观按钮（页面顶部或设置中）即可切换风格。'],
    ['没有网络能用 GUIGGOL 吗？', '可以：网络恢复后消息会自动发送。注册和接收新消息需要网络。'],
    ['如何获取或删除我的数据？', '在设置 › 隐私中：「导出我的数据」会下载一个文件；「删除我的账户」会在 30 天后清除所有内容。'],
    ['GUIGGOL 收费吗？', 'GUIGGOL 专业版每对情侣每月 4.99 美元，全球统一：一人付费，两人共享。前 10 天免费，结束前 3 天会提醒您。一切都在“我的 › 我们的订阅”中。'],
    ['如何付款？', '在网站上：使用银行卡（每月续订，可随时取消）或 Orange Money（先付款并提交交易编号，我们核实后开通套餐，通常在当天完成）。'],
  ],
} as const;
// Appli Android : le paiement passe par Google Play (règle du store : pas d'autre moyen proposé dans l'appli).
const PAY_APP = {
  fr: "Dans l'application, l'abonnement se prend avec Google Play (Profil › Notre abonnement). Il se renouvelle chaque mois et se résilie à tout moment dans Google Play.",
  en: 'In the app, you subscribe with Google Play (Profile › Our subscription). It renews every month and can be cancelled anytime in Google Play.',
  zh: '在应用内通过 Google Play 订阅（我的 › 我们的订阅）。每月自动续订，可随时在 Google Play 中取消。',
} as const;

export default function Aide() {
  const { t, locale } = useI18n();
  const [app, setApp] = useState(false);
  useEffect(() => setApp(isNativeApp()), []);
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil/reglages" className="back-link" aria-label={t.back}>‹</Link><h1>{t.faqTitle}</h1></header>
      {FAQ[locale].map(([q, a], i) => [q, i === FAQ[locale].length - 1 && app ? PAY_APP[locale] : a] as const).map(([q, a]) => (
        <details className="card faq" key={q}><summary>{q}</summary><p>{a}</p></details>
      ))}
    </AppShell>
  );
}
