// Génère le site public guiggol.com (pages légales FR/EN) dans dist-site/, prêt à déposer dans public_html.
// Usage : node tools/build-site.cjs   (nécessite « marked »)
const fs = require('fs');
const path = require('path');
const { marked } = require(process.env.MARKED_PATH || 'marked');
const root = path.resolve(__dirname, '..');
const LOGO = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'assets/brand/guiggol-icon.svg')).toString('base64');
const out = path.join(root, 'dist-site');
fs.rmSync(out, { recursive: true, force: true });

const pages = [
  // [slug FR, fichier FR, slug EN, fichier EN, titre FR, titre EN]
  ['confidentialite', 'politique-de-confidentialite', 'privacy', 'privacy-policy', 'Politique de confidentialité', 'Privacy policy'],
  ['conditions', 'conditions-utilisation', 'terms', 'terms-of-use', "Conditions d'utilisation", 'Terms of use'],
  ['supprimer-compte', 'supprimer-votre-compte', 'delete-account', 'delete-your-account', 'Supprimer votre compte', 'Delete your account'],
  ['securite-enfants', 'normes-securite-enfants', 'child-safety', 'child-safety-standards', 'Normes de sécurité des enfants', 'Child safety standards'],
  ['faq', 'faq', 'faq', 'faq', 'Questions fréquentes', 'FAQ'],
  ['mentions-legales', 'mentions-legales', 'legal-notice', 'legal-notice', 'Mentions légales', 'Legal notice'],
];
const css = `:root{--bg:#FFF9F7;--text:#261A22;--muted:#6E6169;--accent:#D52C78;--plum:#4A1232;--line:#F1E3E9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{background:var(--plum);color:#fff}header .w{max-width:820px;margin:0 auto;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
header a{color:#fff;text-decoration:none}.brand{font-family:"Playfair Display",Georgia,serif;font-size:24px;font-weight:600}
nav a{margin-left:14px;font-size:14px;opacity:.9}main{max-width:820px;margin:0 auto;padding:28px 20px 60px}
h1{font-family:"Playfair Display",Georgia,serif;color:var(--plum);font-size:32px;line-height:1.2}h2{color:var(--plum);margin-top:32px}
a{color:var(--accent)}table{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0;display:block;overflow-x:auto}
th,td{border:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}th{background:#FCE8F1}
footer{border-top:1px solid var(--line);color:var(--muted);font-size:14px}footer .w{max-width:820px;margin:0 auto;padding:20px}
.cards{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin-top:20px}
.card{display:block;background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px;text-decoration:none;color:var(--text)}.card strong{color:var(--plum)}`;

function layout(lang, title, body, altHref, rel) {
  const R = (href) => rel + href.replace(/^\//, '') + (href.endsWith('/') ? 'index.html' : '');
  const other = lang === 'fr' ? ['English', R(altHref)] : ['Français', R(altHref)];
  const home = R(lang === 'fr' ? '/' : '/en/');
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | GUIGGOL</title><meta name="description" content="${lang === 'fr' ? "GUIGGOL. L'amour se construit à deux." : 'GUIGGOL. Love is built together.'}">
<link rel="icon" type="image/svg+xml" href="${LOGO}"><style>${css}</style></head><body>
<header><div class="w"><a class="brand" href="${home}"><img src="${LOGO}" alt="" width="36" height="36" style="vertical-align:middle;border-radius:9px;margin-right:10px">GUIGGOL</a><nav><a href="${other[1]}" hreflang="${lang === 'fr' ? 'en' : 'fr'}">${other[0]}</a><a href="mailto:support@guiggol.com">support@guiggol.com</a></nav></div></header>
<main>${body}</main>
<footer><div class="w">GUIGGOL · ${lang === 'fr' ? 'Contact' : 'Contact'} : <a href="mailto:support@guiggol.com">support@guiggol.com</a> · ${pages.map(p => lang === 'fr' ? `<a href="${R('/' + p[0] + '/')}">${p[4]}</a>` : `<a href="${R('/en/' + p[2] + '/')}">${p[5]}</a>`).join(' · ')}</div></footer>
</body></html>`;
}
function write(rel, html) { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }

for (const [sf, ff, se, fe, tf, te] of pages) {
  write(`${sf}/index.html`, layout('fr', tf, marked.parse(fs.readFileSync(path.join(root, 'docs/legal/fr', ff + '.md'), 'utf8')), `/en/${se}/`, '../'));
  write(`en/${se}/index.html`, layout('en', te, marked.parse(fs.readFileSync(path.join(root, 'docs/legal/en', fe + '.md'), 'utf8')), `/${sf}/`, '../../'));
}
const cards = (lang, rel) => pages.map(p => lang === 'fr' ? `<a class="card" href="${rel}${p[0]}/index.html"><strong>${p[4]}</strong></a>` : `<a class="card" href="${rel}en/${p[2]}/index.html"><strong>${p[5]}</strong></a>`).join('');
write('index.html', layout('fr', 'GUIGGOL', `<h1>L'amour se construit à deux.</h1><p>Deux personnes. Une histoire. Un univers privé.</p><p>GUIGGOL arrive bientôt. Une question ? <a href="mailto:support@guiggol.com">support@guiggol.com</a></p><div class="cards">${cards('fr', '')}</div>`, '/en/', ''));
write('en/index.html', layout('en', 'GUIGGOL', `<h1>Love is built together.</h1><p>Two people. One story. A private world.</p><p>GUIGGOL is coming soon. Questions? <a href="mailto:support@guiggol.com">support@guiggol.com</a></p><div class="cards">${cards('en', '../')}</div>`, '/', '../'));
write('404.html', layout('fr', 'Page introuvable', `<h1>Page introuvable</h1><p><a href="/">Retour à l'accueil</a></p>`, '/en/', '/'));
write('robots.txt', 'User-agent: *\nAllow: /\n');
// En-têtes de sécurité pour Hostinger (Apache / LiteSpeed)
write('.htaccess', [
  '# GUIGGOL : site public. En-têtes de sécurité.',
  'Options -Indexes',
  'ErrorDocument 404 /404.html',
  '<IfModule mod_rewrite.c>',
  '  RewriteEngine On',
  '  RewriteCond %{HTTPS} !=on',
  '  RewriteCond %{REQUEST_URI} !^/\\.well-known/',
  '  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]',
  '  RewriteRule (^|/)\\.(?!well-known/) - [R=404,L]',
  '</IfModule>',
  '<IfModule mod_headers.c>',
  '  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"',
  '  Header always set X-Content-Type-Options "nosniff"',
  '  Header always set X-Frame-Options "DENY"',
  '  Header always set Referrer-Policy "strict-origin-when-cross-origin"',
  '  Header always set Permissions-Policy "geolocation=(), microphone=(), camera=(), payment=()"',
  "  Header always set Content-Security-Policy \"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'\"",
  '</IfModule>',
  ''
].join('\n'));
console.log('Site généré dans dist-site/ :', fs.readdirSync(out).join(', '));
