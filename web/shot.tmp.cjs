const { chromium } = require('@playwright/test');
(async () => {
  const b = await chromium.launch({ executablePath: (require('fs').existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined) });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  for (const v of ['duyet-ot','cham-cong','tinh-ot','tinh-ot-chi-tiet','nhan-su','phong-ban','ngay-le','quy-tac-ot']) {
    await p.goto('http://127.0.0.1:47901/#' + v);
    await p.waitForTimeout(900);
    await p.screenshot({ path: `/tmp/shots/${v}.png` });
  }
  console.log('errors:', JSON.stringify(errors.slice(0, 8)));
  await b.close();
})();
