import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').first().check();
const st = async () => page.evaluate(() => {
  const d = window.__rbDebug; const b = d.world.bodies.get(d.rootId).body;
  const q = b.quaternion;
  const upz = 1 - 2*(q.x*q.x + q.y*q.y);
  const tilt = Math.acos(Math.max(-1, Math.min(1, upz))) * 180 / Math.PI;
  const feet = [...d.world.bodies.values()].filter(x => x.link.name.startsWith('foot_')).map(f => +f.body.position.z.toFixed(3));
  return { z: +b.position.z.toFixed(3), tilt: +tilt.toFixed(1), feet };
});
await page.waitForTimeout(300);
await page.locator('button[aria-label="Close panel"]').click();
await page.waitForTimeout(400);
console.log('t0', JSON.stringify(await st()));
await page.screenshot({ path: '/downloads/p4-stand-t0.png' });
const series = [];
for (let i = 0; i < 12; i++) { await page.waitForTimeout(800); series.push(await st()); }
console.log('series', JSON.stringify(series));
await page.screenshot({ path: '/downloads/p4-stand-t10.png' });
console.log('errs', errs.slice(0,3));
await browser.close();
