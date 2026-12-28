import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2200);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(600);
await page.locator('.toggle input').nth(1).check();
const stats = await page.evaluate(async () => {
  const d = window.__rbDebug;
  const names = [...d.world.bodies.values()].filter(x => x.link.name.startsWith('foot_')).map(x => x.link.name);
  const minmax = Object.fromEntries(names.map(n => [n, { lo: 9, hi: -9 }]));
  for (let i = 0; i < 90; i++) {
    await new Promise(r => setTimeout(r, 40));
    for (const [, lb] of d.world.bodies) {
      if (!lb.link.name.startsWith('foot_')) continue;
      const z = lb.body.position.z;
      const m = minmax[lb.link.name];
      m.lo = Math.min(m.lo, z); m.hi = Math.max(m.hi, z);
    }
  }
  return minmax;
});
console.log(JSON.stringify(stats));
const j = await page.evaluate(() => window.__rbDebug.world.debug().joints.filter(x => /knee|hip/.test(x.name)).slice(0, 6).map(x => [x.name, Math.round(x.angle), Math.round(x.target)]));
console.log(JSON.stringify(j));
await browser.close();
