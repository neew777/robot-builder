import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: '/downloads/p4-panel.png' });
await page.locator('.toggle input').first().check();
await page.waitForTimeout(300);
const st = async () => page.evaluate(() => {
  const d = window.__rbDebug; const root = d.world.bodies.get(d.rootId); const b = root.body;
  const q = b.quaternion, vi = root.visualInverse;
  const lx = q.w*vi.x + q.x*vi.w + q.y*vi.z - q.z*vi.y;
  const ly = q.w*vi.y - q.x*vi.z + q.y*vi.w + q.z*vi.x;
  const tilt = Math.acos(Math.max(-1, Math.min(1, 1 - 2*(lx*lx + ly*ly)))) * 180 / Math.PI;
  const feet = [...d.world.bodies.values()].filter(x => x.link.name.startsWith('foot_')).map(f => +f.body.position.z.toFixed(3));
  return { p: [+b.position.x.toFixed(3), +b.position.y.toFixed(3), +b.position.z.toFixed(3)], tilt: +tilt.toFixed(1), footMax: +Math.max(...feet).toFixed(3) };
});
await page.locator('button[aria-label="Close panel"]').click();
await page.waitForTimeout(400);
const s0 = await st();
await page.screenshot({ path: '/downloads/p4-stand-t0.png' });
const stand = [];
for (let i = 0; i < 13; i++) { await page.waitForTimeout(800); stand.push(await st()); }
await page.screenshot({ path: '/downloads/p4-stand-t10.png' });
const standEnd = stand[stand.length - 1];
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(250);
await page.locator('.toggle input').nth(1).check();
await page.waitForTimeout(250);
await page.locator('button[aria-label="Close panel"]').click();
const walk = [];
for (let i = 0; i < 13; i++) {
  await page.waitForTimeout(700);
  walk.push(await st());
  if (i === 2) await page.screenshot({ path: '/downloads/p4-walk-1.png' });
  if (i === 6) await page.screenshot({ path: '/downloads/p4-walk-2.png' });
  if (i === 10) await page.screenshot({ path: '/downloads/p4-walk-3.png' });
}
const walkEnd = walk[walk.length - 1];
const dist = Math.hypot(walkEnd.p[0] - s0.p[0], walkEnd.p[1] - s0.p[1]);
console.log(JSON.stringify({ s0, standEnd, standTilt: +(standEnd.tilt - s0.tilt).toFixed(1), standZ: [Math.min(...stand.map(s=>s.p[2])), Math.max(...stand.map(s=>s.p[2]))], walkEnd, dist: +dist.toFixed(3), walkTiltMax: Math.max(...walk.map(s=>s.tilt)), walkZ: [Math.min(...walk.map(s=>s.p[2])), Math.max(...walk.map(s=>s.p[2]))], footLift: Math.max(...walk.map(s=>s.footMax)), errs: errs.slice(0,3) }));
await browser.close();
