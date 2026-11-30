// Intègre les documents juridiques (docs/legal/*.md) dans index.html, entre les marqueurs LEGAL-START / LEGAL-END.
// Usage : node tools/build-legal.cjs   (nécessite le paquet « marked »)
const fs = require('fs');
const path = require('path');
const { marked } = require(process.env.MARKED_PATH || 'marked');

const root = path.resolve(__dirname, '..');
const files = {
  fr: { terms: 'conditions-utilisation', policy: 'politique-de-confidentialite', deletion: 'supprimer-votre-compte', child: 'normes-securite-enfants', notice: 'mentions-legales', faq: 'faq' },
  en: { terms: 'terms-of-use', policy: 'privacy-policy', deletion: 'delete-your-account', child: 'child-safety-standards', notice: 'legal-notice', faq: 'faq' },
  zh: { faq: 'faq' },
};
const legal = {};
for (const [lang, docs] of Object.entries(files)) {
  legal[lang] = {};
  for (const [key, name] of Object.entries(docs)) {
    const md = fs.readFileSync(path.join(root, 'docs/legal', lang, name + '.md'), 'utf8');
    // Dans l'appli, les liens relatifs du site pointent vers guiggol.com
    legal[lang][key] = marked.parse(md).replace(/href="\.\.\/([a-z-]+)\/index\.html"/g, (_, slug) => `href="https://guiggol.com/${lang === 'en' ? 'en/' : ''}${slug}/" target="_blank" rel="noopener"`);
  }
}
const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const block = `/*LEGAL-START*/const LEGAL=${JSON.stringify(legal).replace(/<\/script/gi, '<\\/script')};/*LEGAL-END*/`;
if (!/\/\*LEGAL-START\*\/[\s\S]*?\/\*LEGAL-END\*\//.test(html)) throw new Error('marqueurs LEGAL introuvables dans index.html');
fs.writeFileSync(htmlPath, html.replace(/\/\*LEGAL-START\*\/[\s\S]*?\/\*LEGAL-END\*\//, block));
console.log('Documents intégrés :', Object.keys(legal.fr).length, 'documents (FR/EN), FAQ aussi en chinois');
