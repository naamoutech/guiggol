// Bout en bout du vrai produit : interface Next.js + API NestJS + PostgreSQL, deux téléphones.
// Usage : ./tests/run-web-e2e.sh  (démarre une base jetable, l'API et l'interface, puis ce script)
// Variables : WEB_URL (http://localhost:3000), API_LOG (journal de l'API où s'affichent les codes en développement).
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PW_PATH || 'playwright');

const WEB = process.env.WEB_URL || 'http://localhost:3000';
const results = [];
const check = (cond, label) => { results.push([!!cond, label]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };
// Même masquage que l'API (maskForLog) : les journaux ne contiennent jamais la valeur complète (B-14).
const mask = to => to.includes('@') ? `${to.slice(0, 1)}***@${to.split('@')[1]}` : `${to.slice(0, 4)}…${to.slice(-2)}`;
const lastCode = to => {
  const lines = fs.readFileSync(process.env.API_LOG, 'utf8').split('\n').filter(l => l.includes(`pour ${mask(to)} :`));
  return lines.length ? lines[lines.length - 1].trim().slice(-6) : null;
};
const visible = loc => loc.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };

  await a.goto(WEB);
  await a.waitForURL(/\/inscription$/);
  check(true, 'sans session, la page d’accueil mène à l’inscription');
  await shot(a, '1-inscription');

  // Mineur refusé par le serveur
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
  const cookies = await ctxA.cookies();
  const c = cookies.find(x => x.name === '__Host-guiggol_session');
  check(c && c.httpOnly && c.secure && c.sameSite === 'Lax', 'cookie de session __Host-, HttpOnly, Secure, SameSite=Lax');
  check(await visible(a.getByText(/Certifiez votre profil avant le/)), 'rappel du délai de certification (10 jours)');
  await shot(a, '2-accueil');

  await a.getByRole('button', { name: 'Créer notre espace couple' }).click();
  await a.getByRole('button', { name: 'Créer un lien d’invitation' }).click();
  const link = (await a.locator('.invite').textContent()).trim();
  check(/\/rejoindre#[A-Za-z0-9_-]{32}$/.test(link), 'lien d’invitation avec le jeton dans le fragment');
  await shot(a, '3-invitation');

  // Le partenaire ouvre le lien sans compte, s'inscrit par WhatsApp, et rejoint automatiquement.
  await b.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
  check(await visible(b.getByText('Créez votre compte ou connectez-vous')), 'lien ouvert sans compte : on propose de s’inscrire');
  check(!b.url().includes('#'), 'le jeton disparaît de la barre d’adresse');
  await signup(b, { name: 'Mamadou', id: '622 00 00 01', logId: '+224622000001' });
  await b.waitForURL(/\/accueil$/, { timeout: 10000 });
  check(await visible(b.getByText('Avec').filter({ hasText: 'Awa' })), 'après le code WhatsApp, le partenaire est dans le couple avec Awa');
  await shot(b, '4-partenaire');
  await a.reload();
  check(await visible(a.getByText('Avec').filter({ hasText: 'Mamadou' })), 'Awa voit Mamadou comme partenaire');

  // Le même lien ne marche plus pour une troisième personne.
  const ctxC = await browser.newContext(phone); const cP = await ctxC.newPage();
  await signup(cP, { name: 'Kadi', id: 'kadi@example.com' });
  await cP.waitForURL(/\/accueil$/);
  await cP.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
  check(await visible(cP.getByRole('alert')), 'lien déjà utilisé : refusé pour une troisième personne');

  // Langues
  await a.getByRole('button', { name: '中文' }).click();
  check(await visible(a.getByRole('heading', { name: /你好 Awa/ })), 'interface en chinois');
  await a.getByRole('button', { name: 'EN' }).click();
  check(await visible(a.getByRole('heading', { name: 'Hello Awa' })), 'interface en anglais');
  await a.getByRole('button', { name: 'FR' }).click();

  // Déconnexion puis connexion par mot de passe
  await a.getByRole('button', { name: 'Se déconnecter' }).click();
  await a.waitForURL(/\/connexion$/);
  await a.goto(`${WEB}/accueil`);
  await a.waitForURL(/\/connexion$/);
  check(true, 'après déconnexion, l’accueil renvoie à la connexion');
  await a.getByLabel(/E-mail ou numéro/).fill('awa@example.com');
  await a.getByLabel(/^Mot de passe/).fill('mauvais-mot');
  await a.getByRole('button', { name: 'Se connecter' }).click();
  check(await visible(a.getByRole('alert').filter({ hasText: 'incorrect' })), 'mauvais mot de passe refusé');
  await a.getByLabel(/^Mot de passe/).fill('motdepasse-solide');
  await a.getByRole('button', { name: 'Se connecter' }).click();
  await a.waitForURL(/\/accueil$/);
  check(await visible(a.getByRole('heading', { name: 'Bonjour Awa' })), 'connexion par mot de passe');

  check(errors.length === 0, `aucune erreur JavaScript${errors.length ? ' : ' + errors.join(' | ') : ''}`);
  await browser.close();
  const failed = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
