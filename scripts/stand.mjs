import { chromium } from 'playwright-core';
const tag = process.argv[2] || 'a';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(250);
const st = async () => page.evaluate(() => {
  const d = window.__rbDebug;
  const root = d.world.bodies.get(d.rootId);
  const b = root.body;
  const q = b.quaternion, vi = root.visualInverse;
  // link frame = body frame * visualInverse
  const lw = q.w*vi.w - q.x*vi.x - q.y*vi.y - q.z*vi.z;
  const lx = q.w*vi.x + q.x*vi.w + q.y*vi.z - q.z*vi.y;
  const ly = q.w*vi.y - q.x*vi.z + q.y*vi.w + q.z*vi.x;
  const lz = q.w*vi.z + q.x*vi.y - q.y*vi.x + q.z*vi.w;
  const upz = 1 - 2*(lx*lx + ly*ly);
  const tilt = Math.acos(Math.max(-1, Math.min(1, upz))) * 180 / Math.PI;
  const feet = [...d.world.bodies.values()].filter(x => x.link.name.startsWith('foot_')).map(f => +f.body.position.z.toFixed(3));
  let mass = 0; for (const [, lb] of d.world.bodies) mass += lb.body.mass;
  return { z: +b.position.z.toFixed(3), tilt: +tilt.toFixed(1), feet, mass: +mass.toFixed(2) };
});
await page.waitForTimeout(200);
const t0 = await st();
await page.locator('button[aria-label="Close panel"]').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `/downloads/stand-${tag}-t0.png` });
const series = [];
for (let i = 0; i < 13; i++) { await page.waitForTimeout(800); series.push(await st()); }
await page.screenshot({ path: `/downloads/stand-${tag}-t10.png` });
const zs = series.map(s => s.z), tilts = series.map(s => s.tilt);
console.log(JSON.stringify({ tag, t0, mass: t0.mass, zMin: Math.min(...zs), zMax: Math.max(...zs), tiltMax: Math.max(...tilts) - tilts[0], last: series[series.length - 1], errs: errs.slice(0,2) }));
await browser.close();
