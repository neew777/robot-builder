import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
await page.goto(process.env.URL || 'http://localhost:4192/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
const sliders = page.locator('.joint-row input[type=range]');
const set = async (i, v) => {
  await sliders.nth(i).evaluate((el, value) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  await page.waitForTimeout(150);
};
for (const [i, v] of [[0, 30], [1, 60], [2, -60], [3, -20], [4, 45]]) await set(i, v);
await page.locator('.pose-save input').fill('Step one');
await page.locator('.pose-save button').click();
await page.waitForTimeout(300);
for (const [i, v] of [[0, -30], [1, 0], [2, 30]]) await set(i, v);
await page.locator('.pose-save input').fill('Step two');
await page.locator('.pose-save button').click();
await page.waitForTimeout(400);
await page.locator('.sheet-head .icon-button').click();
await page.waitForTimeout(500);
await page.screenshot({ path: '/downloads/p3-viewport.png' });
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await download.saveAs('/downloads/phase3-poses.zip');
console.log('ok');
await browser.close();
