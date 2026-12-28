import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2200);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('.toggle input').first().check();
const body = async () => page.evaluate(() => {
  const d = window.__rbDebug; const b = d.world.bodies.get(d.rootId).body;
  const feet = [...d.world.bodies.values()].filter(x => x.link.name.startsWith('foot_')).map(f => +f.body.position.z.toFixed(3));
  return { p: [+b.position.x.toFixed(3), +b.position.y.toFixed(3), +b.position.z.toFixed(3)], feet };
});
for (let i = 0; i < 5; i++) { await page.waitForTimeout(800); console.log('stand', i, JSON.stringify(await body())); }
await page.locator('.toggle input').nth(1).check();
for (let i = 0; i < 8; i++) { await page.waitForTimeout(800); console.log('walk', i, JSON.stringify(await body())); }
console.log('trace', JSON.stringify(await page.evaluate(() => window.__rbDebug.world.trace())));
await browser.close();
