import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(800);
const setSlider = async (max, value) => {
  await page.evaluate(([m, v]) => {
    const el = [...document.querySelectorAll('input[type=range]')].find((e) => e.max === m);
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [max, value]);
};
await setSlider('60', 5); await setSlider('90', 11);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
const pushBox = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');
if (await pushBox.isChecked()) await pushBox.uncheck();
await page.waitForTimeout(400);
// close the pose panel so the robot is visible
await page.mouse.click(367, 318);
await page.waitForTimeout(300);
const btns = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 40));
console.log('BUTTONS', JSON.stringify(btns));
await page.waitForTimeout(300);
await page.screenshot({ path: '/downloads/w51-walk-a.png' });
await page.waitForTimeout(4000);
await page.screenshot({ path: '/downloads/w51-walk-b.png' });
const hud = await page.evaluate(() => document.body.innerText.split('\n').filter((l) => /tilt|cm\/s|path/.test(l)).join(' | '));
console.log('HUD', hud);
await browser.close();
