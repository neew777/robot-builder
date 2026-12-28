import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.locator('button', { hasText: 'go to the table' }).first().click({ timeout: 8000 });
const read = async () => {
  const t = ((await page.locator('.field-note').filter({ hasText: 'Body' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const note = ((await page.locator('.field-note').filter({ hasText: 'Target' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const m = t.match(/([\d.]+) cm\/s/); const p = t.match(/path (\d+) mm/); const d = t.match(/([\d.]+) m from start/);
  return { speed: m?+m[1]:0, path: p?+p[1]:0, dist: d?+d[1]:0, note };
};
const t0 = Date.now(); let first = null;
for (let i=0;i<12;i++){ await page.waitForTimeout(1250); const r = await read(); if(!first) first = r; console.log(`+${((Date.now()-t0)/1000).toFixed(1)}s`, JSON.stringify(r)); if (r.note.includes('Arrived')) break; }
await page.screenshot({ path: '/downloads/w6-speed.png' });
const last = await read();
console.log('MEASURED avg cm/s =', ((last.path - first.path)/1000 / ((Date.now()-t0)/1000) * 100).toFixed(1), '| net', last.dist, 'm');
await browser.close();
