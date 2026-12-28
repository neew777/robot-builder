import { chromium } from 'playwright-core';
const base = 'https://neew777.github.io/robot-builder/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(base + '?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: '/downloads/live6-01.png' });
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click({ timeout: 10000 });
await page.waitForTimeout(700);
await page.locator('.tree-row', { hasText: 'femur' }).first().locator('.tree-main').click();
await page.waitForTimeout(300);
await page.locator('.bottom-nav button', { hasText: 'Edit' }).click({ timeout: 10000 });
await page.waitForTimeout(600);
await page.locator('.chip', { hasText: 'Carbon' }).first().click({ timeout: 8000 });
await page.waitForTimeout(400);
await page.screenshot({ path: '/downloads/live6-02-carbon.png' });
await page.locator('input[type="file"]').setInputFiles('/downloads/gem-100mm.stl');
await page.waitForTimeout(1800);
console.log('note:', await page.locator('.field-note').filter({ hasText: 'Imported' }).first().textContent());
await page.screenshot({ path: '/downloads/live6-03-imported.png' });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 25000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await dl.saveAs('/downloads/live6-build.zip');
console.log('errors', JSON.stringify(errs.slice(0,3)));
await browser.close();
