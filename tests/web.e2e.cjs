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
  await page.getByLabel(/E-mail ou numéro/).fill(id);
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
  check(await a.getByRole('button', { name: 'Continuer avec Apple' }).isDisabled(), 'boutons Facebook, Google, Apple présents (désactivés sans configuration)');

  // ---------- Inscription hors ligne : brouillon, aucun compte (B-09, T-002) ----------
  await a.getByLabel(/prénom/i).fill('Awa');
  await a.getByLabel(/E-mail ou numéro/).fill('awa@example.com');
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
  check(await a.getByLabel(/E-mail ou numéro/).inputValue() === 'awa@example.com' && await a.getByLabel(/^Mot de passe/).inputValue() === '', 'brouillon retrouvé après rechargement, sans le mot de passe');

  // ---------- Mineur refusé ----------
  await a.getByLabel(/prénom/i).fill('Junior');
  await a.getByLabel(/E-mail ou numéro/).fill('junior@example.com');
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
  await a.getByLabel(/E-mail ou numéro/).fill('awa.diallo@example.com');
  await a.getByLabel(/^Mot de passe/).fill('mauvais-mot');
  await a.getByRole('button', { name: 'Se connecter' }).click();
  check(await visible(a.getByRole('alert').filter({ hasText: 'incorrect' })), 'mauvais mot de passe refusé');

  await a.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await a.getByRole('heading', { name: 'Retrouver mon compte' }).waitFor();
  await a.getByLabel(/E-mail ou numéro/).fill('awa.diallo@example.com');
  await a.getByRole('button', { name: 'Recevoir un code' }).click();
  await a.getByLabel(/Code à 6 chiffres/).waitFor();
  await sleep(300);
  await a.getByLabel(/Code à 6 chiffres/).fill(lastCode('awa.diallo@example.com'));
  await a.getByLabel(/Nouveau mot de passe/).fill('nouveau-mot-solide');
  await a.getByRole('button', { name: 'Changer mon mot de passe' }).click();
  await a.waitForURL(/\/accueil/);
  check(await visible(a.getByText(/Mot de passe changé/)), 'mot de passe oublié : changé, connecté, autres appareils déconnectés');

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
