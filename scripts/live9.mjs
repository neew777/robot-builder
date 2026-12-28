import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(4000);
await page.locator('.bottom-nav button', { hasText: 'Brain' }).click({ timeout: 10000 });
await page.waitForTimeout(500);
await page.locator('.brain-compose input').first().fill('dance for three seconds, move as many legs as you can');
await page.locator('.brain-compose button').first().click();
await page.waitForTimeout(18000);
console.log('card:', (await page.locator('.clip-card').first().textContent().catch(()=>null) || '').slice(0,160));
await page.screenshot({ path: '/downloads/live9-a.png' });
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/live9-b.png' });
await page.locator('button', { hasText: 'Keep it' }).first().click({ timeout: 8000 });
await page.waitForTimeout(800);
await page.screenshot({ path: '/downloads/live9-c-library.png' });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await dl.saveAs('/downloads/live9-build.zip');
console.log('errors', JSON.stringify(errs.slice(0,3)));
await browser.close();
