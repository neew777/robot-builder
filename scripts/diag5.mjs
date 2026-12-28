import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2200);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(800);
const info = async () => page.evaluate(() => {
  const d = window.__rbDebug;
  return { legs: d.world.legs.map(l => [l.key, l.hipSign, l.kneeSign, l.ankleSign]),
           joints: d.world.debug().joints.filter(j=>j.type!=='fixed').slice(0,6).map(j=>[j.name, +j.angle.toFixed(1), +j.target.toFixed(1)]) };
});
console.log('before', JSON.stringify(await info()));
const boxes = page.locator('.toggle input');
console.log('toggles', await boxes.count());
await boxes.nth(1).check();
await page.waitForTimeout(700);
console.log('after', JSON.stringify(await info()));
await page.waitForTimeout(700);
console.log('after2', JSON.stringify(await info()));
await browser.close();
