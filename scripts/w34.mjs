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
await page.waitForTimeout(400);
// the debug hook is published from the physics frame loop
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(2000);

const result = await page.evaluate(() => {
  const d = window.__rbDebug;
  const p = d.project;
  const hips = p.joints.filter((j) => /^hip_/.test(j.name));
  const sideOf = (name) => (name.endsWith('_l') ? 'l' : 'r');

  const pose = (angleFor) => {
    const angles = {};
    for (const h of hips) angles[h.id] = angleFor(h.name);
    const world = d.computeWorld(p, angles);
    let mass = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    const feet = {};
    for (const link of p.links) {
      const t = world.get(link.id);
      if (!t) continue;
      const m = link.mass || 0;
      mass += m;
      cx += m * t.position.x;
      cy += m * t.position.y;
      cz += m * t.position.z;
      if (/^foot_/.test(link.name)) feet[link.name] = { x: t.position.x, y: t.position.y, z: t.position.z };
    }
    return { com: { x: cx / mass, y: cy / mass, z: cz / mass }, feet, mass };
  };

  // Signed distance from a point to the nearest edge of the convex hull of the
  // given feet. Positive means the point is inside.
  const margin = (pts, com) => {
    const sorted = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const q of sorted) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) { const q = sorted[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    const poly = lower.slice(0, -1).concat(upper.slice(0, -1));
    let m = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      m = Math.min(m, (ex * (com.y - a.y) - ey * (com.x - a.x)) / len);
    }
    return m;
  };

  const zero = pose(() => 0);
  const names = Object.keys(zero.feet);

  const singles = {};
  for (const lifted of names) {
    const rest = names.filter((n) => n !== lifted).map((n) => zero.feet[n]);
    singles[lifted] = +(margin(rest, zero.com) * 1000).toFixed(1);
  }

  const tripodA = ['foot_front_l', 'foot_mid_r', 'foot_rear_l'];
  const tripodB = ['foot_front_r', 'foot_mid_l', 'foot_rear_r'];
  const tripods = {
    A: +(margin(tripodA.map((n) => zero.feet[n]), zero.com) * 1000).toFixed(1),
    B: +(margin(tripodB.map((n) => zero.feet[n]), zero.com) * 1000).toFixed(1),
  };

  const lim = 49.4; // degrees, the hip limit
  const sameWay = pose(() => lim);
  const against = pose((n) => (sideOf(n) === 'l' ? lim : -lim));

  return {
    mass: +zero.mass.toFixed(2),
    comZero: { x: +zero.com.x.toFixed(4), y: +zero.com.y.toFixed(4), z: +zero.com.z.toFixed(4) },
    feet: Object.fromEntries(Object.entries(zero.feet).map(([k, v]) => [k, { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(4) }])),
    singleLiftMargins_mm: singles,
    tripodMargins_mm: tripods,
    comSameSign_mm: +(sameWay.com.y * 1000).toFixed(1),
    comAgainst_mm: +(against.com.y * 1000).toFixed(1),
    comAgainstZ_mm: +(against.com.z * 1000).toFixed(1),
  };
});

console.log(JSON.stringify(result));
await browser.close();
