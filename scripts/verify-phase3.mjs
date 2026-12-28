import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4190/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text()); });
await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const shot = async (n) => page.screenshot({ path: `/downloads/p3-${n}.png` });

await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await shot('pose-panel');

const sliders = page.locator('.joint-row input[type=range]');
const count = await sliders.count();
for (const [i, v] of [[0, 60], [1, -40], [2, 35]]) {
  await sliders.nth(i).evaluate((el, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, v);
  await page.waitForTimeout(250);
}
await page.waitForTimeout(600);
await shot('moved');
const values = await page.locator('.joint-value').allInnerTexts();

for (const name of ['Reach', 'Crouch']) {
  await page.locator('.pose-save input').fill(name);
  await page.locator('.pose-save button').click();
  await page.waitForTimeout(400);
}
await sliders.nth(3).evaluate((el) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, '50');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(300);
await page.locator('.pose-save input').fill('Settle-down');
await page.locator('.pose-save button').click();
await page.waitForTimeout(400);
await shot('poses-saved');
const poseCount = await page.locator('.pose-list li').count();
await page.locator('.pose-actions button', { hasText: 'Play poses' }).click();
await page.waitForTimeout(900);
await shot('playing');
await page.waitForTimeout(1500);

const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await download.saveAs('/downloads/phase3-build.zip');
console.log(JSON.stringify({ sliderCount: count, jointValues: values.slice(0, 4), poseCount, errors: errs.slice(0, 4) }));
await browser.close();
