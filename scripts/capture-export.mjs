import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(process.env.URL || 'http://localhost:4190/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2500);
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
const path = '/downloads/' + download.suggestedFilename();
await download.saveAs(path);
console.log(JSON.stringify({ path, name: download.suggestedFilename(), errors: errs.slice(0, 4) }));
await browser.close();
