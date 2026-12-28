import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const k of [80, 40, 20]) {
  const page = await ctx.newPage();
  await page.addInitScript((v) => { window.__rbServo = v; }, k);
  await page.goto('http://localhost:4207/index.html?v=' + Date.now() + k, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
  await page.waitForTimeout(400);
  await page.locator('button', { hasText: 'Watch full screen' }).first().click();
  await page.waitForTimeout(1000);
  await page.locator('.room-actions .chip', { hasText: 'corner' }).click();
  const read = async () => ((await page.locator('.room-note').first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const rows = [];
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(1200); const t = await read(); const tilt = (t.match(/tilt (\d+)/)||[])[1]; const sp = (t.match(/([\d.]+) cm\/s/)||[])[1]; const path = (t.match(/path (\d+) mm/)||[])[1]; rows.push(tilt + 'deg ' + sp + 'cm/s ' + path + 'mm'); }
  console.log('k=' + k, rows.join(' | '));
  await page.screenshot({ path: `/downloads/w18-k${k}.png` });
  await page.close();
}
await browser.close();
