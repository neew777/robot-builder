import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4198/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Brain' }).click({ timeout: 10000 });
await page.waitForTimeout(400);
await page.locator('.brain-compose input').first().fill('dance for three seconds, move as many legs as you can');
await page.locator('.brain-compose button').first().click();
await page.waitForTimeout(16000);
await page.locator('button', { hasText: 'Keep it' }).first().click({ timeout: 8000 }).catch(()=>{});
await page.waitForTimeout(600);
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await dl.saveAs('/downloads/v10-build.zip');
console.log('exported');
await browser.close();
