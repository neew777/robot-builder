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
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(2000);

const snap = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  const root = entries.find(([id]) => id === d.project.rootLinkId);
  const rb = root[1].body;
  const q = rb.quaternion;
  // model up axis is -X
  const up = { x: -1, y: 0, z: 0 };
  const ix = q.w * up.x + q.y * up.z - q.z * up.y;
  const iy = q.w * up.y + q.z * up.x - q.x * up.z;
  const iz = q.w * up.z + q.x * up.y - q.y * up.x;
  const iw = -q.x * up.x - q.y * up.y - q.z * up.z;
  const uz = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x;
  const tilt = (Math.acos(Math.max(-1, Math.min(1, uz))) * 180) / Math.PI;
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => lb.body.position);
  const zmin = Math.min(...feet.map((f) => f.z));
  const stance = feet.filter((f) => f.z - zmin < 0.02).length;
  return {
    x: rb.position.x,
    y: rb.position.y,
    z: rb.position.z,
    tilt,
    stance,
    minFootZ: zmin,
    phase: d.world.gaitPhase ? +d.world.gaitPhase().toFixed(2) : -1,
    feetZ: Object.fromEntries(entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => [lb.link.name.replace('foot_', ''), +(lb.body.position.z * 1000).toFixed(0)])),
  };
};

const start = await page.evaluate(snap);
console.log('start:', JSON.stringify({ x: +start.x.toFixed(3), y: +start.y.toFixed(3), z: +start.z.toFixed(3), tilt: +start.tilt.toFixed(1), stance: start.stance, minFootZ: +start.minFootZ.toFixed(3) }));

await page.locator('button', { hasText: 'Watch full screen' }).first().click();
await page.waitForTimeout(1200);
// aim straight ahead: pick the corner, then just let it walk and measure
await page.locator('.room-actions .chip', { hasText: 'corner' }).click();

const samples = [];
let travelled = 0;
let maxTilt = 0;
let lowestFoot = Infinity;
const t0 = Date.now();
let prev = start;
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(snap);
  travelled += Math.hypot(s.x - prev.x, s.y - prev.y);
  prev = s;
  maxTilt = Math.max(maxTilt, s.tilt);
  lowestFoot = Math.min(lowestFoot, s.minFootZ);
  samples.push({ t: +((Date.now() - t0) / 1000).toFixed(1), tilt: +s.tilt.toFixed(1), phase: s.phase, stance: s.stance, feetZ: s.feetZ });
  if (travelled >= 1.0) break;
}
const last = samples[samples.length - 1];
console.log('samples:', JSON.stringify(samples));
console.log('RESULT', JSON.stringify({
  travelled: +travelled.toFixed(3),
  seconds: last.t,
  speed_cm_s: +((travelled / last.t) * 100).toFixed(1),
  maxTilt: +maxTilt.toFixed(1),
  finalTilt: last.tilt,
  finalStance: last.stance,
  minFootZ: +lowestFoot.toFixed(4),
}));
await page.screenshot({ path: '/downloads/w35-tripod.png' });
await browser.close();
