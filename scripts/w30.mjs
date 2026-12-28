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

// Sample every foot in the body frame for a bit over one gait cycle.
const sample = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  const root = entries.find(([id]) => id === d.project.rootLinkId);
  if (!root) return null;
  const rb = root[1].body;
  const q = rb.quaternion;
  const inv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
  const rot = (v) => {
    const ix = inv.w * v.x + inv.y * v.z - inv.z * v.y;
    const iy = inv.w * v.y + inv.z * v.x - inv.x * v.z;
    const iz = inv.w * v.z + inv.x * v.y - inv.y * v.x;
    const iw = -inv.x * v.x - inv.y * v.y - inv.z * v.z;
    return {
      x: ix * inv.w + iw * -inv.x + iy * -inv.z - iz * -inv.y,
      y: iy * inv.w + iw * -inv.y + iz * -inv.x - ix * -inv.z,
      z: iz * inv.w + iw * -inv.z + ix * -inv.y - iy * -inv.x,
    };
  };
  const feet = {};
  for (const [, lb] of entries) {
    const name = lb.link.name || '';
    if (!/foot/i.test(name)) continue;
    const p = lb.body.position;
    feet[name] = rot({ x: p.x - rb.position.x, y: p.y - rb.position.y, z: p.z - rb.position.z });
  }
  const tilt = (() => {
    const upZ = 1 - 2 * (q.x * q.x + q.y * q.y);
    return Math.acos(Math.max(-1, Math.min(1, upZ))) * 180 / Math.PI;
  })();
  return { feet, tilt };
};

const series = [];
for (let i = 0; i < 12; i++) {
  const s = await page.evaluate(sample);
  if (s) series.push(s);
  await page.waitForTimeout(60);
}

const names = Object.keys(series[0].feet);
console.log('feet found:', names.join(', '));
for (const n of names) {
  const xs = series.map((s) => s.feet[n].x);
  const ys = series.map((s) => s.feet[n].y);
  const zs = series.map((s) => s.feet[n].z);
  console.log(
    n.padEnd(16),
    'x', Math.min(...xs).toFixed(3), 'to', Math.max(...xs).toFixed(3),
    '| y', Math.min(...ys).toFixed(3), 'to', Math.max(...ys).toFixed(3),
    '| z', Math.min(...zs).toFixed(3), 'to', Math.max(...zs).toFixed(3),
  );
}
console.log('tilt over the window:', series[0].tilt.toFixed(0), '->', series[series.length - 1].tilt.toFixed(0));
await browser.close();
