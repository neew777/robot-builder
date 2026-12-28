import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(1800);
await page.locator('.toggle input').nth(1).check();
const body = async () => page.evaluate(() => { const d = window.__rbDebug; const b = d.world.bodies.get(d.rootId).body; return [+b.position.x.toFixed(2), +b.position.y.toFixed(2), +b.position.z.toFixed(2)]; });
const out = [];
for (let i = 0; i < 10; i++) { await page.waitForTimeout(700); out.push(await body()); }
console.log(JSON.stringify(out));
await browser.close();
