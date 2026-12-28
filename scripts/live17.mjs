import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs=[]; page.on('pageerror', e=>errs.push(e.message));
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);
await page.locator('.bottom-nav button', { hasText: 'Parts' }).click();
await page.waitForTimeout(800);
console.log('BOM:', (await page.locator('.bom-block').first().innerText()).replace(/\n+/g,' | ').slice(0,260));
await page.screenshot({ path: '/downloads/live17-bom.png' });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await dl.saveAs('/downloads/live17-build.zip');
console.log('errors', JSON.stringify(errs.slice(0,2)));
await browser.close();
