import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:4190/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Parts' }).click();
await page.waitForTimeout(600);
for (const label of ['Prismatic', 'Continuous', 'Ball', 'Revolute']) {
  await page
    .locator('.library-item')
    .filter({ has: page.locator('.library-label', { hasText: new RegExp('^' + label + '$') }) })
    .first()
    .click();
  await page.waitForTimeout(600);
}
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await download.saveAs('/downloads/alljoints-build.zip');
console.log(JSON.stringify({ errors: errs.slice(0, 3) }));
await browser.close();
