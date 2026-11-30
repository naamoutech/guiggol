// Convertit tools/cdc/cdc.html en PDF A4 avec numéros de page (Chromium via Playwright).
const path = require('path');
const { chromium } = require(process.env.PW_PATH || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve(__dirname, 'cdc.html'), { waitUntil: 'load' });
  await p.pdf({ path: path.resolve(__dirname, '../../docs/GUIGGOL_Cahier_des_charges_v1.0.pdf'), format: 'A4', printBackground: true,
    displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: '<div style="font-family:Inter,sans-serif;font-size:8px;color:#786B73;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>GUIGGOL : Cahier des charges v1.0 (30/11/2026)</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' } });
  await b.close(); console.log('PDF écrit');
})();
