import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(2500);

const measure = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  let mass = 0, cx = 0, cy = 0, cz = 0;
  for (const [, lb] of entries) {
    const m = lb.body.mass || 0;
    mass += m; cx += m * lb.body.position.x; cy += m * lb.body.position.y; cz += m * lb.body.position.z;
  }
  const com = { x: +(cx / mass).toFixed(3), y: +(cy / mass).toFixed(3), z: +(cz / mass).toFixed(3) };
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => lb.body.position);
  const zmin = Math.min(...feet.map((f) => f.z));
  const stance = feet.filter((f) => f.z - zmin < 0.02).length;
  const pts = feet.map((f) => [f.x, f.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const hull = [];
  for (const p of pts) { while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop(); hull.push(p); }
  const lower = [];
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const poly = hull.slice(0, -1).concat(lower.slice(0, -1));
  let margin = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    margin = Math.min(margin, (ex * (com.y - a[1]) - ey * (com.x - a[0])) / len);
  }
  return {
    mass: +mass.toFixed(2),
    com,
    stance,
    feet: feet.length,
    margin: +margin.toFixed(3),
    bodyTop: +Math.max(...entries.map(([, lb]) => lb.body.position.z)).toFixed(3),
  };
};

console.log('STANDING:', JSON.stringify(await page.evaluate(measure)));

// Kinematic CoM shift with every hip driven to +0.4 rad, then -0.4 rad.
const shift = await page.evaluate(() => {
  const d = window.__rbDebug;
  const p = d.project;
  const hips = p.joints.filter((j) => /^hip_/.test(j.name));
  const comFor = (angle) => {
    const angles = {};
    for (const h of hips) angles[h.id] = angle;
    const world = d.computeWorld(p, angles);
    let m = 0, x = 0, y = 0, z = 0;
    for (const link of p.links) {
      const t = world.get(link.id);
      if (!t) continue;
      const mass = link.mass || 0;
      m += mass;
      x += mass * t.position.x;
      y += mass * t.position.y;
      z += mass * t.position.z;
    }
    return { x: x / m, y: y / m, z: z / m, mass: m };
  };
  const footFor = (angle) => {
    const angles = {};
    for (const h of hips) angles[h.id] = angle;
    const world = d.computeWorld(p, angles);
    const out = {};
    for (const link of p.links) {
      if (!/^foot_/.test(link.name)) continue;
      const t = world.get(link.id);
      if (t) out[link.name] = { x: +t.position.x.toFixed(4), y: +t.position.y.toFixed(4), z: +t.position.z.toFixed(4) };
    }
    return out;
  };
  const feetPlus = footFor(22.9);
  const feetMinus = footFor(-22.9);
  const plus = comFor(22.9);
  const minus = comFor(-22.9);
  const zero = comFor(0);
  return { plus, minus, zero, dY: plus.y - minus.y, dX: plus.x - minus.x, feetPlus, feetMinus };
});
console.log('KINEMATIC:', JSON.stringify(shift));
await browser.close();
