// Captures d'écran pour la fiche Google Play : 2 comptes réunis en couple, quelques données, écrans principaux.
// Lancement : copie de tests/run-web-e2e.sh dont la dernière ligne est remplacée par « OUT=<dossier> node tools/store/captures.cjs ».
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { chromium } = require(process.env.PW_PATH);
const WEB = 'http://localhost:3000'; const OUT = process.env.OUT;
const mask = to => `${to.slice(0, 1)}***@${to.split('@')[1]}`;
const lastCode = to => { const l = fs.readFileSync(process.env.API_LOG, 'utf8').split('\n').filter(x => x.includes(`pour ${mask(to)} :`)); return l.length ? l[l.length - 1].trim().slice(-6) : null; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const H = { origin: WEB, 'content-type': 'application/json', 'x-guiggol-request': '1' };
async function api(ctx, p, body) {
  const r = body === undefined ? await ctx.request.get(WEB + '/api' + p, { headers: H }) : await ctx.request.post(WEB + '/api' + p, { headers: H, data: body });
  const t = await r.text(); if (!r.ok()) throw new Error(`${p} ${r.status()} ${t}`); return t ? JSON.parse(t) : {};
}
async function account(ctx, { name, email, gender, birth }) {
  await api(ctx, '/auth/signup', { identifier: email, country: 'GN', displayName: name, birthDate: birth, password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, gender });
  await sleep(300);
  await api(ctx, '/auth/verify', { identifier: email, country: 'GN', code: lastCode(email) });
}
(async () => {
  const browser = await chromium.launch();
  const phone = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, locale: 'fr-FR', isMobile: true, hasTouch: true };
  const A = await browser.newContext({ ...phone, permissions: ['notifications'] }), B = await browser.newContext({ ...phone, permissions: ['notifications'] });
  for (const c of [A, B]) await c.addInitScript(() => { try { localStorage.setItem('guiggol.locale', 'fr'); localStorage.setItem('guiggol.pushPrompt', 'done'); } catch {} });
  await account(A, { name: 'Awa', email: 'awa@exemple.com', gender: 'female', birth: '1995-05-10' });
  await account(B, { name: 'Moussa', email: 'moussa@exemple.com', gender: 'male', birth: '1992-03-21' });
  await api(A, '/couple', { since: '2021-02-14' });
  const inv = await api(A, '/couple/invitations', {});
  await api(B, '/couple/join', { token: inv.link.split(/[\/=#?]/).pop() });
  const say = (c, body) => api(c, '/messages', { clientId: crypto.randomUUID(), body });
  await say(B, 'Bonjour mon cœur ☀️ Bien dormi ?');
  await say(A, 'Oui ! Et toi ? On dîne ensemble ce soir ?');
  await say(B, 'Avec plaisir. Je réserve à 20 h 🍽️');
  await say(A, 'Parfait, j’ai hâte ❤️');
  for (const [c, t] of [[A, 'Notre premier voyage à Kindia'], [B, 'Anniversaire de rencontre'], [A, 'Dimanche à la plage']]) {
    try { await api(c, '/memories', { title: t, note: 'Un moment rien qu’à nous.', takenOn: '2026-08-14', visibility: 'couple' }); } catch (e) { console.log('memory', e.message.slice(0, 120)); }
  }
  for (const [t, a] of [['Réserver le restaurant', 'partner'], ['Acheter des fleurs', 'me'], ['Préparer le week-end', 'both']]) {
    try { await api(A, '/tasks', { title: t, assign: a, priority: 'medium' }); } catch (e) { console.log('task', e.message.slice(0, 120)); }
  }
  try { await api(A, '/together/dates', { kind: 'custom', label: 'Week-end à Dubréka', day: '2027-01-16', yearly: true }); } catch (e) { console.log('date', e.message.slice(0, 120)); }
  for (const [c, t, m] of [[A, 3, 'Notre premier voyage ensemble, inoubliable.'], [B, 7, 'Merci pour chaque jour à tes côtés.']]) {
    try { await api(c, '/cards', { clientId: crypto.randomUUID(), template: t, message: m }); } catch (e) { console.log('card', e.message.slice(0, 160)); }
  }
  const p = await A.newPage();
  const shots = [['1-accueil', '/accueil'], ['2-messages', '/messages'], ['3-souvenirs', '/souvenirs'], ['4-taches', '/taches'], ['5-dates', '/dates'], ['6-profil', '/profil']];
  for (const [n, u] of shots) {
    await p.goto(WEB + u); await p.waitForLoadState('networkidle'); await sleep(1500);
    await p.evaluate(() => { for (const el of document.querySelectorAll('section, .card, div')) { if (el.children.length && el.textContent.trim().startsWith('🔔') && el.textContent.includes('Notifications sur cet appareil')) { el.remove(); break; } } });
    await sleep(300);
    await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot', n, p.url());
  }
  const q = await browser.newContext({ ...phone }); await q.addInitScript(() => { try { localStorage.setItem('guiggol.locale', 'fr'); } catch {} });
  const qp = await q.newPage(); await qp.goto(WEB + '/connexion'); await qp.waitForLoadState('networkidle'); await sleep(1000);
  await qp.screenshot({ path: path.join(OUT, '0-connexion.png') }); console.log('shot connexion', qp.url());
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
