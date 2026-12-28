import { chromium } from 'playwright-core';
const base = process.env.URL || 'http://localhost:4191/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(base + '?v=' + Date.now(), { waitUntil: 'load', timeout: 25000 });
await page.waitForTimeout(2500);
// import a mesh onto a femur, then export
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
await page.waitForTimeout(600);
await page.locator('.tree-row', { hasText: 'femur' }).first().locator('.tree-main').click();
await page.waitForTimeout(300);
await page.locator('.bottom-nav button', { hasText: 'Edit' }).click();
await page.waitForTimeout(500);
await page.locator('input[type="file"]').setInputFiles('/downloads/gem-100mm.stl');
await page.waitForTimeout(1500);
console.log('note:', await page.locator('.field-note').filter({ hasText: 'Imported' }).first().textContent());
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
const path = '/downloads/' + dl.suggestedFilename();
await dl.saveAs(path);
console.log(JSON.stringify({ path, errors: errs.slice(0,3) }));
await browser.close();
