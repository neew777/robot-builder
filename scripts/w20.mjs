import { chromium } from 'playwright-core';

const measure = () => {
  const d = window.__rbDebug;
  if (!d) return { error: 'no debug hook' };
  const entries = [...d.world.bodies.entries()];
  let mass = 0, cx = 0, cy = 0, cz = 0;
  for (const [, lb] of entries) {
    const m = lb.body.mass || 0;
    mass += m; cx += m * lb.body.position.x; cy += m * lb.body.position.y; cz += m * lb.body.position.z;
  }
  const com = { x: cx / mass, y: cy / mass, z: cz / mass };
  const feet = entries
    .filter(([, lb]) => /foot/i.test(lb.link.name || ''))
    .map(([, lb]) => ({ name: lb.link.name, x: lb.body.position.x, y: lb.body.position.y, z: lb.body.position.z }));
  if (feet.length < 3) return { com, mass, feet: feet.length, note: 'no feet found' };
  const zmin = Math.min(...feet.map((f) => f.z));
  const stance = feet.filter((f) => f.z - zmin < 0.02);
  // convex hull (gift wrap) of the stance feet in the floor plane
  const pts = stance.map((f) => [f.x, f.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const hull = [];
  for (const p of pts) { while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop(); hull.push(p); }
  const lower = [];
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const poly = hull.slice(0, -1).concat(lower.slice(0, -1));
  // margin: distance from the CoM to each edge, positive when the CoM is inside
  let minMargin = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    const side = (ex * (com.y - a[1]) - ey * (com.x - a[0])) / len;
    minMargin = Math.min(minMargin, side);
  }
  return {
    mass: +mass.toFixed(3),
    com: { x: +com.x.toFixed(3), y: +com.y.toFixed(3), z: +com.z.toFixed(3) },
    feet: feet.length,
    stance: stance.length,
    hull: poly.length,
    margin: +minMargin.toFixed(4),
    bodyZ: +Math.max(...entries.map(([, lb]) => lb.body.position.z)).toFixed(3),
  };
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(2500);
console.log('STANDING:', JSON.stringify(await page.evaluate(measure)));
await page.locator('label.toggle', { hasText: 'tripod gait' }).locator('input').check();
let worst = Infinity, worstAt = 0;
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(700);
  const m = await page.evaluate(measure);
  if (m.margin < worst) { worst = m.margin; worstAt = i; }
  console.log(`t+${((i+1)*0.7).toFixed(1)}s margin ${m.margin} m stance ${m.stance}/${m.feet} com ${m.com.x},${m.com.y} bodyZ ${m.bodyZ}`);
}
console.log('WORST MARGIN', worst, 'at sample', worstAt);
await browser.close();
