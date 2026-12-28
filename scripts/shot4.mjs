import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(2200);
await page.screenshot({ path: '/downloads/p4-panel-physics.png' });
await page.locator('button[aria-label="Close panel"]').click();
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/p4-stand.png' });
const read = async () => page.locator('.field-note').first().innerText().catch(() => '');
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').nth(1).check();
await page.waitForTimeout(400);
await page.locator('button[aria-label="Close panel"]').click();
const marks = [];
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(i === 0 ? 300 : 550);
  await page.screenshot({ path: `/downloads/p4-walk${i + 1}.png` });
  marks.push(await page.evaluate(() => { const d = window.__rbDebug; const b = d.world.bodies.get(d.rootId).body; return [+b.position.x.toFixed(2), +b.position.z.toFixed(2)]; }));
}
console.log(JSON.stringify({ marks, errs: errs.slice(0, 3) }));
await browser.close();
