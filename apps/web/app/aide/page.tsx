'use client';
// Questions fréquentes (Profil › Réglages › Questions fréquentes, D-049).
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { AppShell } from '../../lib/ui';

const FAQ = {
  fr: [
    ['Qui peut voir mes messages et mes souvenirs ?', 'Seulement votre partenaire, et seulement ce que vous partagez. Un souvenir est personnel par défaut. Les messages restent entre vous deux.'],
    ['Comment inviter mon ou ma partenaire ?', "À l'accueil, créez votre espace couple puis partagez le lien d'invitation. Il est valable 7 jours, pour une seule personne."],
    ['Comment envoyer un message vocal ?', "Dans Messages, laissez le champ vide : le bouton rond devient un micro. Touchez-le pour enregistrer (2 minutes au plus), puis touchez l'avion pour envoyer."],
    ["Comment changer l'apparence ?", "Touchez deux fois le bouton d'apparence (en haut des pages ou dans Réglages) pour passer d'une ambiance à l'autre."],
    ['Puis-je utiliser GUIGGOL sans connexion ?', "Oui : vos messages partent dès que le réseau revient. Une connexion est nécessaire pour s'inscrire et pour recevoir les nouveautés."],
    ['Comment récupérer ou supprimer mes données ?', 'Dans Réglages › Confidentialité : « Exporter mes données » télécharge un fichier ; « Supprimer mon compte » efface tout après 30 jours.'],
    ['Combien coûte GUIGGOL ?', "Pendant la phase pilote, tout est gratuit. L'offre Premium (un seul abonnement pour le couple) arrivera plus tard."],
  ],
  en: [
    ['Who can see my messages and memories?', 'Only your partner, and only what you share. A memory is personal by default. Messages stay between the two of you.'],
    ['How do I invite my partner?', 'On Home, create your couple space and share the invitation link. It is valid for 7 days, for one person.'],
    ['How do I send a voice message?', 'In Messages, leave the field empty: the round button becomes a microphone. Tap it to record (2 minutes max), then tap the plane to send.'],
    ['How do I change the look?', 'Double-tap the appearance button (at the top of pages or in Settings) to switch between moods.'],
    ['Can I use GUIGGOL offline?', 'Yes: your messages are sent as soon as the network is back. A connection is needed to sign up and to receive new messages.'],
    ['How do I get or delete my data?', 'In Settings › Privacy: “Export my data” downloads a file; “Delete my account” erases everything after 30 days.'],
    ['How much does GUIGGOL cost?', 'During the pilot everything is free. The Premium offer (one subscription for the couple) will come later.'],
  ],
  zh: [
    ['谁能看到我的消息和回忆？', '只有您的伴侣，而且只能看到您分享的内容。回忆默认是私人的。消息只在你们两人之间。'],
    ['如何邀请我的伴侣？', '在首页创建情侣空间，然后分享邀请链接。链接 7 天内有效，仅限一人使用。'],
    ['如何发送语音消息？', '在消息页面保持输入框为空：圆形按钮会变成麦克风。点击开始录音（最长 2 分钟），再点击纸飞机发送。'],
    ['如何更改外观？', '双击外观按钮（页面顶部或设置中）即可切换风格。'],
    ['没有网络能用 GUIGGOL 吗？', '可以：网络恢复后消息会自动发送。注册和接收新消息需要网络。'],
    ['如何获取或删除我的数据？', '在设置 › 隐私中：「导出我的数据」会下载一个文件；「删除我的账户」会在 30 天后清除所有内容。'],
    ['GUIGGOL 收费吗？', '试点期间全部免费。高级版（一对情侣一份订阅）将在以后推出。'],
  ],
} as const;

export default function Aide() {
  const { t, locale } = useI18n();
  return (
    <AppShell>
      <header className="page-head with-back"><Link href="/profil/reglages" className="back-link" aria-label={t.back}>‹</Link><h1>{t.faqTitle}</h1></header>
      {FAQ[locale].map(([q, a]) => (
        <details className="card faq" key={q}><summary>{q}</summary><p>{a}</p></details>
      ))}
    </AppShell>
  );
}
