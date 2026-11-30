// Test de bout en bout du prototype index.html (Playwright, Chromium, écran de téléphone).
// Usage : node tests/prototype.e2e.cjs  (Playwright installé)
const path = require('path');
const { chromium } = require(process.env.PW_PATH || 'playwright');

const results = [];
const check = (cond, label) => { results.push([!!cond, label]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); }); // polices Google indisponibles hors ligne : repli prévu
  const shots = process.env.SHOTS_DIR;
  const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png'), fullPage: false }); };

  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  check(await page.getAttribute('link[rel=manifest]', 'href') === 'manifest.webmanifest' && JSON.parse(require('fs').readFileSync(path.resolve(__dirname, '../manifest.webmanifest'), 'utf8')).display === 'fullscreen', 'appli installable en plein écran (barres du téléphone masquées, visibles d’un glissement)');
  // Premier lancement : directement sur l'accueil, langue à choisir en haut (obligatoire)
  check(await page.locator('#goSignup').isVisible() && await page.locator('#langBar [data-lang]').count() === 3, 'premier lancement : accueil affiché, choix de la langue en haut (FR, EN, 中文)');
  await page.click('#goSignup');
  check(await page.locator('#goSignup').isVisible() && await page.locator('#langPrompt').isVisible(), 'sans langue choisie : inscription bloquée, invitation à choisir la langue');
  await page.click('[data-lang=fr]');
  check(await page.getAttribute('[data-lang=fr]', 'aria-checked') === 'true' && await page.locator('#langPrompt').count() === 0, 'langue choisie d’un toucher');
  check(await page.locator('h1', { hasText: 'GUIGGOL' }).isVisible(), 'accueil affiché');
  for (const p of ['facebook', 'google', 'apple']) check(await page.locator('#soc-' + p).isVisible(), `bouton ${p} présent`);
  check(await page.locator('#loginBtn').isVisible() && await page.locator('#goSignup').isVisible(), 'connexion et « Créer un compte » présents');
  await shot('01-accueil');

  // Documents juridiques complets lisibles dans l'appli
  await page.click('#goLegal');
  check(await page.locator('[data-doc]').count() === 6, 'documents légaux : FAQ + 5 documents proposés');
  for (const k of ['terms', 'policy', 'deletion', 'child', 'notice']) {
    await page.click(`[data-doc=${k}]`);
    const txt = await page.textContent('.legaldoc');
    check(txt.length > 800 && txt.includes('Thierno Ousmane Diallo') || (k === 'deletion' && txt.includes('support@guiggol.com')), `document « ${k} » complet`);
    check(!/À COMPLÉTER|À DÉCIDER|À VALIDER|TO COMPLETE/.test(txt), `document « ${k} » sans champ à compléter`);
    if (k === 'policy') await shot('01c-politique');
    await page.click('#dback');
  }
  await page.click('#dno');

  // Connexion sociale : mineur refusé, puis majeur accepté (Apple : adresse relais)
  await page.click('#soc-apple');
  check((await page.textContent('main')).includes('privaterelay.appleid.com'), 'Apple : adresse relais affichée');
  const d16 = new Date(); d16.setFullYear(d16.getFullYear() - 16);
  await page.fill('#birth', d16.toISOString().slice(0, 10));
  await page.check('#terms');
  await page.click('button[type=submit]');
  check((await page.textContent('#errors')).includes('18 ans'), 'connexion sociale : 16 ans refusé');
  await shot('01b-profil-apple');
  await page.click('#back');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  check(await page.locator('#langPrompt').isVisible(), 'données effacées : la langue est redemandée sur l’accueil');
  await page.click('[data-lang=fr]');

  // Inscription : mineur refusé
  await page.click('#goSignup');
  await page.fill('#name', 'Awa');
  await page.fill('#id', 'Awa@Example.com');
  await page.fill('#pass', 'motdepasse1');
  const d17 = new Date(); d17.setFullYear(d17.getFullYear() - 17);
  await page.fill('#birth', d17.toISOString().slice(0, 10));
  await page.check('#terms');
  await page.click('button[type=submit]');
  check((await page.textContent('#errors')).includes('18 ans'), 'inscription refusée à 17 ans');

  // Mot de passe : l'œil affiche puis masque la saisie
  check(await page.getAttribute('#pass', 'type') === 'password', 'mot de passe masqué par défaut');
  await page.click('.pweye[data-for=pass]');
  check(await page.getAttribute('#pass', 'type') === 'text' && await page.getAttribute('.pweye[data-for=pass]', 'aria-pressed') === 'true', 'œil : mot de passe visible');
  await page.click('.pweye[data-for=pass]');
  check(await page.getAttribute('#pass', 'type') === 'password', 'œil : mot de passe masqué à nouveau');
  // Date de naissance : saisie directe avec barres automatiques
  await page.fill('#birth', '');
  await page.type('#birth', '12031994');
  check(await page.inputValue('#birth') === '12/03/1994', 'date tapée directement : 12031994 devient 12/03/1994');
  // Calendrier : année et mois en listes, puis le jour
  await page.click('#birthCal');
  check(await page.isVisible('#birthPop') && (await page.locator('#birthPop .calY option').first().textContent()) === String(new Date().getFullYear() - 18), 'calendrier : années en liste, la plus récente = 18 ans');
  await page.selectOption('#birthPop .calY', '1990'); await page.selectOption('#birthPop .calM', '7'); await shot('02b-calendrier');
  await page.click('.calday[data-iso="1990-07-21"]');
  check(await page.inputValue('#birth') === '21/07/1990' && !(await page.isVisible('#birthPop')), 'calendrier : 21 juillet 1990 choisi en 3 gestes');

  // Inscription hors ligne : aucun compte créé, saisie conservée
  await page.fill('#birth', '1995-06-15');
  await page.click('#netBtn');
  await page.fill('#pass', 'motdepasse1');
  await page.click('button[type=submit]');
  check((await page.textContent('#errors')).includes("pas encore créé"), 'hors ligne : message clair, compte non créé (T-002)');
  check(await page.inputValue('#name') === 'Awa', 'hors ligne : saisie conservée');
  await shot('02-inscription-hors-ligne');
  await page.click('#netBtn');

  // Inscription en ligne → code
  await page.fill('#pass', 'motdepasse1');
  await page.click('button[type=submit]');
  check(await page.locator('#demoCodeValue').isVisible(), 'écran de vérification affiché');
  check((await page.textContent('main')).includes('awa@example.com'), 'e-mail normalisé en minuscules');
  await page.fill('#code', '000000');
  await page.click('button[type=submit]');
  check((await page.textContent('#errors')).includes('4 essai'), 'code faux : essais restants affichés');
  check(await page.isDisabled('#resend'), 'renvoi du code temporisé');
  const code = (await page.textContent('#demoCodeValue')).trim();
  await page.fill('#code', code);
  await page.click('button[type=submit]');
  await shot('03-couple');

  // Couple + invitation
  await page.fill('#cname', 'Awa & Moussa');
  const met = new Date(); met.setDate(met.getDate() - 412);
  await page.click('#cmetCal');
  const futureDisabled = await page.locator('#cmetPop .calday[disabled]').count();
  check(await page.locator('#cmetPop .calY option').first().textContent() === String(new Date().getFullYear()), 'date de rencontre : même calendrier (année en liste, jusqu’à cette année)');
  check(new Date().getDate() === new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() || futureDisabled > 0, 'date de rencontre : jours futurs grisés');
  await page.click('#cmetCal');
  await page.fill('#cmet', '');
  await page.type('#cmet', met.toISOString().slice(0, 10).split('-').reverse().join(''));
  check(await page.inputValue('#cmet') === met.toISOString().slice(0, 10).split('-').reverse().join('/'), 'date de rencontre : saisie directe avec barres automatiques');
  await page.click('button[type=submit]');
  check((await page.textContent('#inviteLink')).startsWith('https://app.guiggol.com/rejoindre/'), "lien d'invitation généré");
  await page.click('#accept');
  check((await page.textContent('main')).includes('Invitation acceptée'), 'invitation acceptée');
  await page.click('#skip');
  check(await page.locator('nav.tabs').isVisible(), 'navigation basse affichée');
  check(['411','412'].includes((await page.textContent('#daysCount')).trim()), 'compteur de jours ensemble');
  check(await page.getAttribute('#musicBtn', 'aria-pressed') === 'false' && (await page.textContent('#musicBtn')).includes('Audio off'), 'musique coupée par défaut, libellé « Audio off »');
  // Double toucher sur une zone vide : apparence suivante (jour -> nuit), puis retour
  await page.dblclick('main .kicker');
  check(await page.evaluate(() => document.documentElement.dataset.theme) === 'nuit', 'double clic sur l’écran : apparence suivante (Nuit)');
  await page.dblclick('#musicBtn').catch(()=>{}); await page.waitForTimeout(100);
  check(await page.evaluate(() => document.documentElement.dataset.theme) === 'nuit', 'double clic sur un bouton : apparence inchangée');
  if (await page.evaluate(() => window.__music.playing)) { await page.click('#musicBtn'); }
  await page.waitForTimeout(800);
  await page.click('[data-tab=profile]'); await page.click('#appearBtn');
  const thNow = () => page.evaluate(() => document.documentElement.dataset.theme);
  const dlgOpen = () => page.evaluate(() => document.getElementById('dlg').open);
  await page.click('[data-theme-opt=printemps]');
  check(await page.isVisible('#thConfirm') && (await page.textContent('#thQ')).includes('Printemps') && await thNow() === 'printemps', 'clic sur une apparence : aperçu + demande de confirmation');
  await page.click('#thNo');
  check(!(await page.isVisible('#thConfirm')) && await thNow() === 'nuit' && await dlgOpen(), 'Non : la confirmation disparaît, retour à l’apparence d’avant, on peut choisir encore');
  await page.click('[data-theme-opt=jour]'); await page.click('#thYes');
  check(await thNow() === 'jour' && !(await dlgOpen()), 'Oui : apparence validée et fenêtre fermée');
  await page.click('[data-tab=home]');
  await page.click('#musicBtn');
  await page.waitForTimeout(400);
  await page.waitForTimeout(1200);
  const m1 = await page.evaluate(() => { const a = window.__music.audio.jour; return { on: window.__music.playing, track: window.__music.track, src: a && a.src, paused: a && a.paused, t: a && a.currentTime, err: a && a.error && a.error.code }; });
  check((await page.textContent('#musicBtn')).includes('Audio on'), 'libellé « Audio on » une fois activée');
  check(m1.on && m1.track === 'jour' && m1.src.endsWith('assets/music/jour.mp3') && !m1.paused && m1.t > 0 && !m1.err, 'musique activée : fichier « jour.mp3 » en lecture');
  check(await page.evaluate(() => document.documentElement.dataset.theme) === 'jour', 'apparence Jour (première version) par défaut');
  await page.waitForTimeout(800); await shot('04-accueil-couple');
  // Cercle conseil : carte « Bientôt » et règles
  await page.click('#cercleBtn');
  await page.waitForTimeout(300); await shot('04c-cercle');
  const rules = await page.textContent('#dlg');
  check(rules.includes('Cercle conseil') && rules.includes('Jamais en tête-à-tête') && rules.includes('Les deux partenaires doivent accepter'), 'Cercle conseil : règles affichées (jamais en tête-à-tête, double accord)');
  await page.click('#cercleInt');
  check((await page.textContent('#cercleInt')).includes('Intérêt noté'), 'Cercle conseil : intérêt enregistré');
  await page.click('#dno');
  // Certification du profil : un seul compte par personne (D-033)
  check((await page.textContent('.verifycard')).includes('10 jour'), 'certification : bandeau avec 10 jours de délai');
  check(await page.evaluate(() => { const v = document.querySelector('#verifyCard'), h = document.querySelector('.hello'); return !!v && !!h && (v.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) > 0; }), 'certification : bandeau compact tout en haut de l’accueil');
  check(await page.evaluate(() => document.querySelector('#verifyDetails > div').getBoundingClientRect().height) < 2, 'certification : détails repliés par défaut');
  await page.hover('#verifyCard'); await page.waitForTimeout(400); await shot('04f-certif-pourquoi');
  check(await page.evaluate(() => document.querySelector('#verifyDetails > div').getBoundingClientRect().height) > 20 && (await page.textContent('#verifyDetails')).includes('un seul compte'), 'certification : texte complet déplié au survol');
  await page.mouse.move(0, 700); await page.waitForTimeout(400);
  check(await page.evaluate(() => document.querySelector('#verifyDetails > div').getBoundingClientRect().height) < 2, 'détails repliés quand le curseur s’éloigne');
  await page.click('#verifyMore'); await page.mouse.move(0, 700); await page.waitForTimeout(400);
  check(await page.getAttribute('#verifyMore', 'aria-expanded') === 'true' && await page.evaluate(() => document.querySelector('#verifyDetails > div').getBoundingClientRect().height) > 20, 'détails aussi dépliés au toucher (téléphone)');
  await page.click('#verifyMore'); await page.waitForTimeout(400);
  check(await page.getAttribute('#verifyMore', 'aria-expanded') === 'false' && await page.evaluate(() => document.getElementById('verifyDetails').offsetHeight) < 4, 'certification repliée par un second toucher, même avec le pointeur dessus');
  await page.click('#verifyCard .vrow>svg'); await page.waitForTimeout(400);
  check(await page.getAttribute('#verifyMore', 'aria-expanded') === 'true', 'le bouclier déplie aussi la certification');
  await page.click('#verifyCard .vrow>svg'); await page.mouse.move(0, 700); await page.waitForTimeout(400);
  await page.locator('.verifycard').scrollIntoViewIfNeeded(); await shot('04d-certif-bandeau');
  await page.click('#verifyBtn'); await page.waitForTimeout(300); await shot('04e-certif-fenetre');
  const vtxt = await page.textContent('#dlg');
  check(vtxt.includes('uniquement pour') && vtxt.includes('pas de selfie') && await page.locator('#vConsent, input[name=vm]').count() === 0, 'certification : photo de la pièce seule, sans selfie, but expliqué');
  check(await page.isVisible('#vUp') && await page.getAttribute('#vCam', 'capture') === 'environment', 'certification : prendre une photo ou choisir un fichier sur l’appareil');
  await page.setInputFiles('#vFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  check(await page.isVisible('#vErr') && (await page.textContent('#vErr')).includes('Format non accepté'), 'fichier non accepté : message clair');
  await page.setInputFiles('#vFile', { name: 'piece.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(11 * 1024 * 1024) });
  check((await page.textContent('#vErr')).includes('10 Mo'), 'fichier de plus de 10 Mo refusé');
  await page.setInputFiles('#vFile', { name: 'piece.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  check((await page.textContent('#dlg')).includes('photo supprimée'), 'pièce choisie sur l’appareil (PDF) : lue, profil certifié');
  await page.click('#dno');
  check(await page.locator('.verifycard').count() === 0, 'certifié : le bandeau disparaît');
  await page.evaluate(() => window.scrollTo(0, 620));
  await page.waitForTimeout(300); await shot('04b-accueil-suite');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#pulse');
  await page.waitForTimeout(2200);
  check(/Reçu|Lu|Envoyé/.test(await page.textContent('#pulseState')), '« Je pense à toi » envoyé et suivi');
  await page.click('#themeBtn');
  check(await page.locator('[data-theme-opt]').count() === 5, 'Apparence : 5 choix proposés');
  for (const th of ['nuit', 'ete', 'hiver', 'printemps', 'jour']) {
    await page.click(`[data-theme-opt=${th}]`); await page.click('#thYes');
    check(await page.evaluate(() => document.documentElement.dataset.theme) === th, `Apparence « ${th} » appliquée`);
    await page.waitForTimeout(1400);
    check(await page.evaluate((th) => window.__music.track === th && !window.__music.audio[th].paused && !window.__music.audio[th].error, th), `musique : fichier « ${th}.mp3 » en lecture`);
    if (th !== 'jour') { await page.waitForTimeout(700); await shot('04-theme-' + th); await page.click('#themeBtn'); }
  }
  await page.click('[data-tab=home]').catch(()=>{});
  await page.click('#musicBtn');
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__music.playing) === false, 'musique coupée d’un toucher');
  // La musique ne démarre jamais seule, même si elle était allumée avant de fermer
  await page.click('#musicBtn'); await page.waitForTimeout(300);
  await page.reload(); await page.waitForTimeout(300);
  await page.click('.hello h1');  await page.waitForTimeout(600);
  check(await page.getAttribute('#musicBtn', 'aria-pressed') === 'false' && await page.evaluate(() => !window.__music.playing), 'réouverture : musique coupée, pas de démarrage automatique');

  // Messagerie : envoi hors ligne puis reprise sans doublon
  check(await page.evaluate(() => { const n = document.querySelector('nav.tabs').getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect(); return n.top >= m.bottom - 1; }), 'la barre de menu ne recouvre jamais le contenu (accueil)');
  await page.click('[data-tab=chat]');
  check(await page.evaluate(() => { const n = document.querySelector('nav.tabs').getBoundingClientRect(), c = document.querySelector('#composer').getBoundingClientRect(); return c.bottom <= n.top + 1; }), 'zone de saisie au-dessus de la barre de menu (messages)');
  await page.click('#netBtn');
  await page.fill('#msg', 'Je pense à toi');
  await page.press('#msg', 'Enter');
  check((await page.textContent('#chatList')).includes('Sur cet appareil uniquement'), 'message hors ligne : état « sur cet appareil »');
  await shot('05-chat-hors-ligne');
  await page.click('#netBtn');
  await page.waitForTimeout(2600);
  const mine = await page.locator('.bubble.me').count();
  check(mine === 2, 'reprise réseau : geste + message envoyés une seule fois chacun (aucun doublon)');
  check(/Lu|Reçu/.test(await page.textContent('#chatList')), 'message livré au partenaire après reconnexion');
  await shot('06-chat-en-ligne');

  // Souvenirs : personnel par défaut, invisible au partenaire, partage puis révocation
  await page.click('[data-tab=memories]');
  await page.click('#addMem');
  await page.waitForTimeout(1200);
  check((await page.textContent('main')).includes('Personnel'), 'souvenir personnel par défaut');
  check((await page.textContent('main')).includes('Sauvegardé'), '« Sauvegardé » affiché après confirmation');
  await page.click('#asPartner');
  check(await page.locator('.memory').count() === 0, 'vue partenaire : le souvenir personnel est invisible (T-003)');
  await page.click('#asPartner');
  await page.click('[data-act=share]');
  await page.click('#asPartner');
  check(await page.locator('.memory').count() === 1, 'après partage : visible par le partenaire (T-004)');
  await shot('07-vue-partenaire');
  await page.click('#asPartner');
  await page.click('[data-act=revoke]');
  await page.click('#asPartner');
  check(await page.locator('.memory').count() === 0, 'après révocation : de nouveau invisible (T-004)');
  await page.click('#asPartner');

  // Profil : aucune promesse E2EE, export, suppression
  await page.click('[data-tab=profile]');
  check((await page.textContent('main')).includes("n'utilise pas de chiffrement de bout en bout"), 'transparence : pas de promesse E2EE');
  check((await page.textContent('#helpMail')).trim() === 'E-mail : support@guiggol.com' && await page.evaluate(() => { const r = document.querySelector('#helpMail').getBoundingClientRect(); return r.height < 60; }), 'e-mail d’assistance sur une seule ligne');
  check(await page.getAttribute('#helpMail', 'href') === 'mailto:support@guiggol.com?subject=GUIGGOL', 'assistance par e-mail proposée');
  check(await page.getAttribute('#helpWa', 'href') === 'https://wa.me/8617786102215', 'assistance WhatsApp : lien vers +86 177 8610 2215');
  check(!/SMS/.test(await page.textContent('main')), 'aucune mention de SMS dans le profil');
  await shot('08-profil');
  check((await page.textContent('.premium')).includes('4,99 $') && (await page.textContent('.premium')).includes('14 j'), 'Premium : 4,99 $ par mois pour le couple, essai de 14 jours');
  check(await page.locator('#pMusic').count() === 0, 'musique : un seul bouton (aucun interrupteur dans le Profil)');
  await page.click('#faqBtn');
  const faq = await page.textContent('.legaldoc');
  check(faq.includes('Questions fréquentes') && faq.includes('ne démarre jamais toute seule') && faq.includes('avant de vous inscrire'), 'FAQ : musique et choix de la langue expliqués');
  await page.click('#dno');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const exported = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  check(exported.format === 'guiggol-export-v1' && exported.messages.length >= 1, 'export des données au format documenté (T-014)');
  await page.click('#delete');
  await page.fill('#dw', 'SUPPRIMER');
  await page.click('#dok');
  check(await page.locator('#goSignup').isVisible(), 'suppression du compte : retour à l’accueil');
  const stored = await page.evaluate(() => localStorage.getItem('guiggol-proto-v1'));
  check(stored === null || !JSON.parse(stored).user, 'suppression : plus aucune donnée de compte dans le navigateur');

  // Langue : changeable seulement avant la connexion, depuis l'écran d'accueil
  await page.click('[data-lang=en]');
  check(await page.locator('text=Create an account').isVisible(), 'écran d’accueil en anglais');
  await page.click('[data-lang=zh]');
  check(await page.evaluate(() => document.documentElement.lang) === 'zh-CN' && (await page.textContent('main')).includes('创建账户'), 'écran d’accueil en chinois');
  await shot('11-chinois');
  // Connexion Google : la langue choisie ne change plus ensuite
  await page.click('#soc-google');
  await page.fill('#birth', '1994-03-12');
  await page.check('#terms');
  await page.click('button[type=submit]');
  check(await page.locator('#cname').isVisible() && (await page.textContent('h1')).includes('二人空间'), 'connexion Google en chinois : espace couple proposé');
  check(await page.locator('[data-lang]').count() === 0, 'plus de changement de langue une fois connecté');

  // Grand écran : le fond de page contraste avec l'appli (retour utilisateurs)
  await page.setViewportSize({ width: 1280, height: 800 });
  const bgs = await page.evaluate(() => [getComputedStyle(document.body).backgroundImage, getComputedStyle(document.querySelector('.app')).backgroundColor]);
  check(bgs[0].includes('gradient') && bgs[1] === 'rgb(255, 249, 247)', 'grand écran : fond contrasté autour de l’appli');
  await page.waitForTimeout(600); await shot('09-ordinateur');
  for (const [dev, w] of [['iphone', 393], ['samsung', 360]]) {
    await page.click(`[data-dev=${dev}]`);
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => { const a = document.querySelector('.app'); return { w: a.clientWidth, sb: getComputedStyle(document.querySelector('.statusbar')).display }; });
    check(info.w === w && info.sb === 'flex', `simulation ${dev} : largeur ${w} px et barre d'état`);
    await shot('10-' + dev);
  }
  await page.click('[data-dev=none]');

  check(errors.length === 0, `aucune erreur JavaScript (${errors.join(' | ')})`);
  await browser.close();
  const failed = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})();
