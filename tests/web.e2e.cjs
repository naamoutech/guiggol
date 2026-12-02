// Bout en bout du vrai produit : interface Next.js + API NestJS + PostgreSQL, plusieurs téléphones.
// Usage : ./tests/run-web-e2e.sh  (démarre une base jetable, l'API et l'interface, puis ce script)
// Variables : WEB_URL (http://localhost:3000), API_LOG (journal de l'API où s'affichent les codes en développement), SHOTS_DIR (captures).
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PW_PATH || 'playwright');

const WEB = process.env.WEB_URL || 'http://localhost:3000';
const results = [];
const check = (cond, label) => { results.push([!!cond, label]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };
// Même masquage que l'API (maskForLog) : les journaux ne contiennent jamais la valeur complète (B-14).
const mask = to => to.includes('@') ? `${to.slice(0, 1)}***@${to.split('@')[1]}` : `${to.slice(0, 4)}…${to.slice(-2)}`;
const log = () => fs.readFileSync(process.env.API_LOG, 'utf8');
const lastCode = to => {
  const lines = log().split('\n').filter(l => l.includes(`pour ${mask(to)} :`));
  return lines.length ? lines[lines.length - 1].trim().slice(-6) : null;
};
const visible = loc => loc.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const noHScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function chooseFrench(page) {
  await page.goto(WEB);
  await page.waitForURL(/\/langue/);
  await page.getByRole('button', { name: /Français/ }).click();
}
async function signup(page, { name, id, country = 'GN', logId }) {
  await page.goto(`${WEB}/inscription`);
  await page.getByLabel(/prénom/i).fill(name);
  await page.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill(id);
  if (country !== 'GN') await page.getByLabel(/^Pays/).selectOption(country);
  await page.getByLabel(/Date de naissance/).fill('1994-05-10');
  await page.getByLabel(/^Mot de passe/).fill('motdepasse-solide');
  await page.getByLabel(/J'accepte/).check();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await page.waitForURL(/\/code$/);
  await sleep(300);
  await page.getByLabel(/Code à 6 chiffres/).first().fill(lastCode(logId || id));
  await page.getByRole('button', { name: 'Valider' }).click();
}

(async () => {
  const browser = await chromium.launch();
  const phone = { viewport: { width: 390, height: 844 }, locale: 'fr-FR' };
  const ctxA = await browser.newContext(phone), ctxB = await browser.newContext(phone);
  const a = await ctxA.newPage(), b = await ctxB.newPage();
  const errors = [];
  for (const p of [a, b]) { p.on('pageerror', e => errors.push(e.message)); }
  const shots = process.env.SHOTS_DIR;
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png'), fullPage: true }); };

  // ---------- Langue au premier lancement (D-029) ----------
  await a.goto(WEB);
  await a.waitForURL(/\/langue/);
  check(await visible(a.getByRole('button', { name: /中文/ })), 'premier lancement : choix de la langue obligatoire (FR, EN, 中文)');
  await shot(a, '0-langue');
  await a.getByRole('button', { name: /English/ }).click();
  await a.waitForURL(/\/inscription$/);
  check(await visible(a.getByRole('heading', { name: 'Create my account' })), 'langue anglaise appliquée à l’inscription');
  await a.getByRole('link', { name: /English · change/ }).click();
  await a.getByRole('button', { name: /Français/ }).click();
  await a.waitForURL(/\/inscription$/);
  check(await visible(a.getByRole('heading', { name: 'Créer mon compte' })), 'langue changée depuis l’écran d’accueil, avant connexion');
  await shot(a, '1-inscription');

  // ---------- Connexions sociales visibles, désactivées tant qu'aucun fournisseur n'est configuré ----------
  // D-040 : seuls les fournisseurs configurés sur le serveur sont affichés ; ici aucun.
  check(await a.getByRole('button', { name: /Continuer avec (Apple|Google|Facebook)/ }).count() === 0 && await a.getByRole('link', { name: /Continuer avec/ }).count() === 0, 'aucun bouton Facebook, Google, Apple sans configuration du serveur');

  // ---------- Inscription hors ligne : brouillon, aucun compte (B-09, T-002) ----------
  await a.getByLabel(/prénom/i).fill('Awa');
  await a.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill('awa@example.com');
  await a.getByLabel(/Date de naissance/).fill('1994-05-10');
  await a.getByLabel(/^Mot de passe/).fill('motdepasse-solide');
  await a.getByLabel(/J'accepte/).check();
  await ctxA.setOffline(true);
  check(await visible(a.getByRole('status').filter({ hasText: 'Hors ligne' })), 'bandeau réseau : « Hors ligne » affiché');
  await a.getByRole('button', { name: 'Créer mon compte' }).click();
  check(await visible(a.getByText(/votre compte n'est pas encore créé/)), 'hors ligne : compte non créé annoncé, aucun faux succès');
  check(a.url().endsWith('/inscription') && !log().includes(mask('awa@example.com')), 'hors ligne : aucune requête, aucun code envoyé');
  await ctxA.setOffline(false);
  check(await visible(a.getByRole('status').filter({ hasText: 'Connexion rétablie' })), 'bandeau réseau : « Connexion rétablie »');
  await a.reload();
  check(await a.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).inputValue() === 'awa@example.com' && await a.getByLabel(/^Mot de passe/).inputValue() === '', 'brouillon retrouvé après rechargement, sans le mot de passe');

  // ---------- Mineur refusé ----------
  await a.getByLabel(/prénom/i).fill('Junior');
  await a.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill('junior@example.com');
  await a.getByLabel(/Date de naissance/).fill('2012-01-01');
  await a.getByLabel(/^Mot de passe/).fill('motdepasse-solide');
  await a.getByLabel(/J'accepte/).check();
  await a.getByRole('button', { name: 'Créer mon compte' }).click();
  check(await visible(a.getByRole('alert').filter({ hasText: '18 ans' })), 'inscription refusée avant 18 ans, message clair');

  await signup(a, { name: 'Awa', id: 'awa@example.com' });
  await a.waitForURL(/\/accueil$/);
  check(await visible(a.getByRole('heading', { name: 'Bonjour Awa' })), 'code e-mail accepté : compte activé et connecté');
  const c = (await ctxA.cookies()).find(x => x.name === '__Host-guiggol_session');
  check(c && c.httpOnly && c.secure && c.sameSite === 'Lax', 'cookie de session __Host-, HttpOnly, Secure, SameSite=Lax');
  check(await visible(a.getByText(/Certifiez votre profil avant le/)), 'rappel du délai de certification (10 jours)');
  check(await visible(a.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Profil' })), 'navigation basse : Accueil, Profil');
  check(await a.getByRole('button', { name: /^(FR|EN|中文)$/ }).count() === 0, 'aucun sélecteur de langue dans l’appli connectée');
  check(!fs.readFileSync(process.env.API_LOG, 'utf8').includes('awa@example.com'), 'journal de l’API : jamais l’adresse complète');
  await shot(a, '2-accueil');

  // ---------- Couple, invitation par lien et QR (B-12) ----------
  await a.getByRole('button', { name: 'Créer notre espace couple' }).click();
  await a.getByRole('button', { name: 'Créer un lien d’invitation' }).click();
  const link = (await a.locator('.invite').textContent()).trim();
  check(/\/rejoindre#[A-Za-z0-9_-]{32}$/.test(link), 'lien d’invitation avec le jeton dans le fragment');
  check(await visible(a.getByRole('img', { name: 'Code QR de l’invitation' })), 'code QR de l’invitation affiché');
  await shot(a, '3-invitation');

  // Le partenaire ouvre le lien sans compte ni langue choisie : langue d'abord, puis inscription WhatsApp et entrée dans le couple.
  await b.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
  await b.waitForURL(/\/langue/);
  check(!b.url().includes(link.split('#')[1]), 'le jeton n’apparaît jamais dans l’adresse envoyée au serveur');
  await b.getByRole('button', { name: /Français/ }).click();
  check(await visible(b.getByText('Créez votre compte ou connectez-vous')), 'lien ouvert sans compte : on propose de s’inscrire');
  await signup(b, { name: 'Mamadou', id: '622 00 00 01', logId: '+224622000001' });
  await b.waitForURL(/\/accueil$/, { timeout: 10000 });
  check(await visible(b.getByText('Avec').filter({ hasText: 'Awa' })), 'après le code WhatsApp, le partenaire est dans le couple avec Awa');
  await shot(b, '4-partenaire');
  await a.reload();
  check(await visible(a.getByText('Avec').filter({ hasText: 'Mamadou' })), 'Awa voit Mamadou comme partenaire');

  const ctxC = await browser.newContext(phone); const cP = await ctxC.newPage();
  await chooseFrench(cP);
  await signup(cP, { name: 'Kadi', id: 'kadi@example.com' });
  await cP.waitForURL(/\/accueil$/);
  await cP.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
  check(await visible(cP.getByRole('alert')), 'lien déjà utilisé : refusé pour une troisième personne');

  // ---------- Profil : apparences (5), installation, canaux ----------
  await a.getByRole('navigation').getByRole('link', { name: 'Profil' }).click();
  await a.waitForURL(/\/profil$/);
  check(await a.getByRole('radio').count() === 5, '5 apparences proposées');
  await a.getByRole('radio', { name: /Nuit/ }).click();
  check(await a.evaluate(() => document.documentElement.dataset.theme) === 'nuit', 'apparence Nuit appliquée');
  await shot(a, '5-profil-nuit');
  await a.reload();
  check(await a.evaluate(() => document.documentElement.dataset.theme) === 'nuit', 'apparence gardée après rechargement');
  for (const th of ['Été', 'Hiver', 'Printemps', 'Jour']) await a.getByRole('radio', { name: new RegExp(th) }).click();
  check(await a.evaluate(() => document.documentElement.dataset.theme) === 'jour', 'les 5 apparences s’appliquent');
  check(await visible(a.getByRole('heading', { name: 'Installer GUIGGOL' })), 'carte d’installation de l’appli');
  check(await visible(a.locator('.install-hint').filter({ hasText: 'Ordinateur' })), 'installation : consigne adaptée à l’appareil');

  // Changement d'e-mail (B-11)
  await a.getByRole('button', { name: /Changer ou ajouter/ }).click();
  await a.getByLabel(/Nouvel e-mail/).fill('awa.diallo@example.com');
  await a.getByRole('button', { name: 'Recevoir un code' }).click();
  await sleep(300);
  await a.getByLabel(/Code à 6 chiffres/).fill(lastCode('awa.diallo@example.com'));
  await a.getByRole('button', { name: 'Valider' }).click();
  check(await visible(a.getByText(/ancien e-mail ou numéro a reçu un avis/)), 'changement d’e-mail confirmé, ancien canal averti');
  check(await visible(a.getByText('a***@example.com')), 'adresse affichée masquée');
  check(log().includes(`avis channel_changed (email) pour ${mask('awa@example.com')}`), 'avis de sécurité envoyé à l’ancienne adresse');

  // ---------- Déconnexion, mot de passe oublié (B-11) ----------
  await a.getByRole('button', { name: 'Se déconnecter' }).click();
  await a.waitForURL(/\/connexion$/);
  await a.goto(`${WEB}/accueil`);
  await a.waitForURL(/\/connexion$/);
  check(true, 'après déconnexion, l’accueil renvoie à la connexion');
  await a.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill('awa.diallo@example.com');
  await a.getByLabel(/^Mot de passe/).fill('mauvais-mot');
  await a.getByRole('button', { name: 'Se connecter' }).click();
  check(await visible(a.getByRole('alert').filter({ hasText: 'incorrect' })), 'mauvais mot de passe refusé');

  await a.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await a.getByRole('heading', { name: 'Retrouver mon compte' }).waitFor();
  await a.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill('awa.diallo@example.com');
  await a.getByRole('button', { name: 'Recevoir un code' }).click();
  await a.getByLabel(/Code à 6 chiffres/).waitFor();
  await sleep(300);
  await a.getByLabel(/Code à 6 chiffres/).fill(lastCode('awa.diallo@example.com'));
  await a.getByLabel(/Nouveau mot de passe/).fill('nouveau-mot-solide');
  await a.getByRole('button', { name: 'Changer mon mot de passe' }).click();
  await a.waitForURL(/\/accueil/);
  check(await visible(a.getByText(/Mot de passe changé/)), 'mot de passe oublié : changé, connecté, autres appareils déconnectés');


  // ---------- Souvenirs, photos, partage, confidentialité (Phase 2) ----------
  // Photo de test : un vrai JPEG avec une position GPS dans l'EXIF ; l'appli doit la retirer avant l'envoi.
  const base64 = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#D52C78'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.fillRect(80, 80, 200, 160); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; });
  const raw = Buffer.from(base64, 'base64');
  const tiff = Buffer.from('4949' + '2a00' + '08000000' + '0100' + '2588' + '0400' + '01000000' + '1a000000' + '00000000', 'hex');
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const gpsJpeg = Buffer.concat([raw.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, app1.length + 2]), app1, raw.subarray(2)]);
  const photoFile = path.join(require('os').tmpdir(), 'guiggol-e2e-gps.jpg');
  fs.writeFileSync(photoFile, gpsJpeg);

  await a.getByRole('navigation').getByRole('link', { name: 'Souvenirs' }).click();
  await a.waitForURL(/\/souvenirs$/);
  check(await a.getByRole('radio', { name: /Personnel/ }).isChecked(), 'portée choisie avant l’envoi : « Personnel » par défaut (B-17)');
  await a.getByLabel('Titre').fill('Plage de Roum');
  await a.getByLabel(/Note/).fill('Notre premier voyage');
  await a.getByLabel(/Photo/).setInputFiles(photoFile);
  await a.locator('form img.mem-photo').waitFor({ timeout: 8000 });
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  check(await visible(a.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByText('Sauvegardé')), 'photo envoyée puis « Sauvegardé » après vérification du serveur (B-16)');
  check(await visible(a.getByText('Empreinte SHA-256 vérifiée')), 'empreinte SHA-256 vérifiée affichée');
  const imgOk = await a.locator('.mem img.mem-photo').first().evaluate(img => new Promise(ok => { if (img.complete) ok(img.naturalWidth > 0); else { img.onload = () => ok(img.naturalWidth > 0); img.onerror = () => ok(false); } }));
  check(imgOk, 'photo affichée par un lien signé de quelques minutes');
  check(!log().includes('location_metadata'), 'position GPS retirée sur le téléphone : photo acceptée par le serveur');
  await shot(a, '7-souvenirs');

  await b.goto(`${WEB}/souvenirs`);
  check(await visible(b.getByText('Aucun souvenir pour l’instant.')), 'souvenir personnel invisible pour le partenaire');
  await a.getByRole('button', { name: 'Voir comme mon partenaire' }).click();
  check(await visible(a.getByText('Votre partenaire ne voit encore aucun souvenir')), '« Voir comme mon partenaire » : rien tant que tout est personnel');
  await a.getByRole('button', { name: 'Revenir à ma vue' }).click();
  await a.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByRole('button', { name: 'Partager' }).click();
  await a.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByRole('button', { name: 'Retirer le partage' }).waitFor();
  await b.reload();
  check(await visible(b.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByText('De Awa')), 'après « Partager », le partenaire voit le souvenir (B-18)');
  const bImg = await b.locator('.mem img.mem-photo').first().evaluate(img => new Promise(ok => { if (img.complete) ok(img.naturalWidth > 0); else { img.onload = () => ok(img.naturalWidth > 0); img.onerror = () => ok(false); } }));
  check(bImg, 'le partenaire voit la photo partagée');
  check(await b.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByRole('button').count() === 0, 'le partenaire ne peut ni modifier, ni retirer, ni supprimer');
  await shot(b, '8-partenaire-souvenir');
  await a.locator('.mem').filter({ hasText: 'Plage de Roum' }).getByRole('button', { name: 'Retirer le partage' }).click();
  check(await visible(a.getByText(/ne pourra plus y accéder depuis GUIGGOL/)), 'retrait : avertissement honnête (copie déjà téléchargée)');
  await b.reload();
  check(await visible(b.getByText('Aucun souvenir pour l’instant.')), 'après le retrait, le partenaire ne voit plus rien (T-004)');

  await a.getByLabel('Titre').fill('Premier rendez-vous');
  await a.getByRole('radio', { name: /Partagé avec votre partenaire/ }).check();
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.mem').filter({ hasText: 'Premier rendez-vous' }).waitFor();
  await b.reload();
  check(await visible(b.locator('.mem').filter({ hasText: 'Premier rendez-vous' })), 'souvenir partagé dès l’envoi visible chez le partenaire');
  await a.locator('.mem').filter({ hasText: 'Premier rendez-vous' }).getByRole('button', { name: 'Modifier' }).click();
  await a.locator('.mem form').getByLabel('Titre').fill('Premier rendez-vous à Kaloum');
  await a.locator('.mem form').getByRole('button', { name: 'Enregistrer' }).click();
  check(await visible(a.locator('.mem h3').filter({ hasText: 'Kaloum' })), 'souvenir modifié');
  await a.setViewportSize({ width: 360, height: 780 });
  check(await noHScroll(a), 'Souvenirs à 360 px : aucun défilement horizontal');
  await a.setViewportSize({ width: 390, height: 844 });

  // Centre de confidentialité : export, séparation, suppression de compte (B-19 à B-21).
  await a.getByRole('navigation').getByRole('link', { name: 'Profil' }).click();
  await a.getByRole('link', { name: 'Confidentialité' }).click();
  await a.waitForURL(/\/confidentialite$/);
  check(await visible(a.getByText('1 personnel(s) · 1 partagé(s)')), 'centre de confidentialité : ce qui est personnel et partagé');
  const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Exporter mes données' }).click()]);
  const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  check(exported.format === 'guiggol-export-v1' && exported.memories.length === 2 && exported.memories.some(m => m.photo && m.photo.sha256), 'export : fichier JSON avec mes souvenirs et mes photos (B-20)');
  await shot(a, '9-confidentialite');

  await b.goto(`${WEB}/confidentialite`);
  await b.getByRole('button', { name: 'Quitter l\'espace couple' }).click();
  await b.getByRole('button', { name: 'Oui' }).click();
  check(await visible(b.getByText('Vous avez quitté l’espace couple.')), 'quitter l’espace couple : immédiat');
  await a.goto(`${WEB}/souvenirs`);
  await a.locator('.mem').first().waitFor();
  check(await a.getByRole('button', { name: 'Voir comme mon partenaire' }).count() === 0 && await a.locator('.mem').count() === 2, 'séparation : Awa garde ses deux souvenirs');
  check(await visible(a.locator('.mem').filter({ hasText: 'Kaloum' }).getByText(/^Personnel/)), 'séparation : plus rien n’est partagé');

  await cP.goto(`${WEB}/confidentialite`);
  await cP.getByLabel(/Tapez SUPPRIMER/).fill('supprimer');
  await cP.getByLabel('Votre mot de passe').fill('mauvais');
  await cP.getByRole('button', { name: 'Supprimer définitivement mon compte' }).click();
  check(await visible(cP.getByRole('alert').filter({ hasText: 'incorrect' })), 'suppression du compte : mot de passe exigé');
  await cP.getByLabel('Votre mot de passe').fill('motdepasse-solide');
  await cP.getByRole('button', { name: 'Supprimer définitivement mon compte' }).click();
  await cP.waitForURL(/\/connexion$/);
  await cP.getByLabel(/^E-mail( ou numéro WhatsApp)?$/).fill('kadi@example.com');
  await cP.getByLabel(/^Mot de passe/).fill('motdepasse-solide');
  await cP.getByRole('button', { name: 'Se connecter' }).click();
  check(await visible(cP.getByRole('alert')), 'compte supprimé : connexion impossible (D-023)');

  // ---------- Responsive : 360 px et 1440 px (B-04) ----------
  await a.setViewportSize({ width: 360, height: 780 });
  check(await noHScroll(a), '360 px : aucun défilement horizontal');
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.reload();
  const rail = await a.getByRole('navigation', { name: 'Navigation principale' }).boundingBox();
  check(rail && rail.height > 600 && rail.x === 0 && await noHScroll(a), '1440 px : navigation latérale, aucun défilement horizontal');
  await shot(a, '6-ordinateur');

  // ---------- PWA (B-13) ----------
  const manifest = await (await a.request.get(`${WEB}/manifest.webmanifest`)).json();
  check(manifest.display === 'standalone' && manifest.icons.some(i => i.purpose === 'maskable'), 'manifeste PWA : standalone, icône maskable');
  const sw = await a.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r; });
  check(sw, 'service worker enregistré');

  check(errors.length === 0, `aucune erreur JavaScript${errors.length ? ' : ' + errors.join(' | ') : ''}`);
  await browser.close();
  const failed = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
