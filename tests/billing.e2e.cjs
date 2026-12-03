// Paiements (D-089) dans le vrai produit : Notre abonnement (Orange Money), validation par l'équipe, Pro actif.
// Usage : E2E_SCRIPT=tests/billing.e2e.cjs ./tests/run-web-e2e.sh   (SHOTS_DIR pour les captures)
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PW_PATH || 'playwright');

const WEB = process.env.WEB_URL || 'http://localhost:3000';
const results = [];
const check = (cond, label) => { results.push([!!cond, label]); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };
const mask = to => `${to.slice(0, 1)}***@${to.split('@')[1]}`;
const lastCode = to => { const l = fs.readFileSync(process.env.API_LOG, 'utf8').split('\n').filter(x => x.includes(`pour ${mask(to)} :`)); return l.length ? l[l.length - 1].trim().slice(-6) : null; };
const visible = loc => loc.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const noHScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const call = (p, method, url, body) => p.evaluate(async ([m, u, b]) => {
  const r = await fetch(u, { method: m, headers: { 'x-guiggol-request': '1', ...(b ? { 'content-type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : null });
  return r.json();
}, [method, url, body]);

// Compte créé par l'API (le formulaire d'inscription a ses propres tests) ; la langue est choisie à l'écran.
async function signup(page, name, id) {
  await page.goto(WEB); await page.waitForURL(/\/langue/);
  await page.getByRole('button', { name: /Français/ }).click();
  await page.waitForURL(/\/inscription/);
  await call(page, 'POST', '/api/auth/signup', { identifier: id, country: 'GN', displayName: name, birthDate: '1994-05-10', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, gender: 'female' });
  await sleep(300);
  const v = await call(page, 'POST', '/api/auth/verify', { identifier: id, country: 'GN', code: lastCode(id) });
  if (!v.userId) throw new Error('inscription : ' + JSON.stringify(v));
  await page.goto(`${WEB}/accueil`);
}

(async () => {
  const browser = await chromium.launch();
  const phone = { viewport: { width: 390, height: 844 }, locale: 'fr-FR' };
  const [ca, cb, cadm] = await Promise.all([browser.newContext(phone), browser.newContext(phone), browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' })]);
  const [a, b, adm] = await Promise.all([ca.newPage(), cb.newPage(), cadm.newPage()]);
  const errors = [];
  for (const p of [a, b, adm]) p.on('pageerror', e => errors.push(e.message));
  const shots = process.env.SHOTS_DIR;
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png'), fullPage: true }); };

  await signup(a, 'Awa', 'awa.pay@example.com');
  await signup(b, 'Moussa', 'moussa.pay@example.com');
  await signup(adm, 'Equipe', 'naamoutech1@gmail.com');
  await call(a, 'POST', '/api/couple', {});
  const inv = await call(a, 'POST', '/api/couple/invitations', {});
  await call(b, 'POST', '/api/couple/join', { token: String(inv.link).split('#')[1] });

  // ---------- Notre abonnement : prix en dollars, Orange Money ----------
  await a.goto(`${WEB}/abonnement`);
  check(await visible(a.getByText('4,99 $', { exact: true })), 'prix unique affiché : 4,99 $');
  check(await visible(a.getByText(/Essai gratuit/)), 'essai gratuit en cours');
  check(await visible(a.getByRole('button', { name: /Payer avec Orange Money/ })), 'Orange Money proposé sur le site');
  check(await a.getByRole('button', { name: /Payer par carte/ }).count() === 0, 'carte non proposée tant que Paddle n’est pas réglé');
  await a.getByRole('button', { name: /Payer avec Orange Money/ }).click();
  check(await visible(a.getByText('+224 629 30 38 22')), 'numéro Orange Money de réception affiché');
  check(!/GNF|franc/i.test(await a.locator('main').innerText()), 'aucun montant ni mention en francs guinéens dans l’appli');
  check(await noHScroll(a), 'abonnement : aucun débordement à 390 px');
  await shot(a, 'pay-1-orange-money-formulaire');
  await a.getByLabel('Montant envoyé (tel qu’indiqué dans le SMS)').fill('43 500');
  await a.getByLabel('Numéro de transaction').fill('MP261203.1234.A00001');
  await a.getByLabel('Votre numéro Orange Money').fill('+224 629 00 00 01');
  await a.getByRole('button', { name: 'Envoyer ma déclaration' }).click();
  check(await visible(a.getByText(/Déclaration reçue \(transaction MP261203\.1234\.A00001\)/)), 'déclaration envoyée : en cours de vérification');
  await shot(a, 'pay-2-en-attente');
  await b.goto(`${WEB}/abonnement`);
  check(await visible(b.getByText(/Déclaration reçue/)), 'le partenaire voit aussi la déclaration en attente');

  // ---------- Validation par l'équipe (ordinateur) ----------
  await adm.goto(`${WEB}/admin/paiements`);
  check(await visible(adm.getByText(/Déclaré : 43\s500 pour 1 mois/)), 'équipe : déclaration listée avec le montant déclaré');
  await adm.getByLabel(/Taux du jour/).fill('8900');
  check(await visible(adm.getByText(/Montant insuffisant/)), 'équipe : montant insuffisant au-delà de la tolérance de 2 % (taux 8 900)');
  check(await adm.getByRole('button', { name: 'Valider' }).isDisabled(), 'équipe : « Valider » bloqué si le montant est insuffisant');
  await adm.getByLabel(/Taux du jour/).fill('8650');
  check(await visible(adm.getByText(/Montant suffisant/)), 'équipe : montant suffisant au taux 8 650');
  await shot(adm, 'pay-3-equipe-validation');
  await adm.getByRole('button', { name: 'Valider' }).click();
  check(await visible(adm.getByText('Décision enregistrée.')), 'équipe : paiement validé');
  check(await noHScroll(adm), 'équipe : aucun débordement à 1366 px');
  await a.goto(`${WEB}/admin/paiements`);
  check(await visible(a.getByText('Accès réservé à l’équipe.')), 'un client ne peut pas ouvrir la page de validation');

  // ---------- Pro actif pour les deux ----------
  for (const [p, n] of [[a, 'Awa'], [b, 'Moussa']]) {
    await p.goto(`${WEB}/abonnement`);
    check(await visible(p.locator('.pro-on').getByText('Actif')), `${n} : forfait Pro actif`);
    check(await visible(p.getByText(/Se termine le .* \(pas de renouvellement automatique\)/)), `${n} : date de fin, sans renouvellement automatique`);
  }
  await shot(a, 'pay-4-pro-actif');
  await a.setViewportSize({ width: 820, height: 1000 }); check(await noHScroll(a), 'abonnement : aucun débordement à 820 px');
  await a.setViewportSize({ width: 1366, height: 900 }); check(await noHScroll(a), 'abonnement : aucun débordement à 1366 px');
  await shot(a, 'pay-5-pro-actif-ordinateur');
  check(errors.length === 0, `aucune erreur JavaScript${errors.length ? ' : ' + errors.join(' | ') : ''}`);

  await browser.close();
  const failed = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
