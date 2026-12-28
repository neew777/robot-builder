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
await page.waitForTimeout(1500);
await page.locator('label.toggle', { hasText: 'tripod gait' }).locator('input').check();
// stage one: step in place, no body push
const push = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');
if (await push.isChecked()) await push.uncheck();
await page.waitForTimeout(800);

const snap = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  const root = entries.find(([id]) => id === d.project.rootLinkId);
  const rb = root[1].body;
  const q = rb.quaternion;
  const up = { x: -1, y: 0, z: 0 };
  const ix = q.w * up.x + q.y * up.z - q.z * up.y;
  const iy = q.w * up.y + q.z * up.x - q.x * up.z;
  const iz = q.w * up.z + q.x * up.y - q.y * up.x;
  const iw = -q.x * up.x - q.y * up.y - q.z * up.z;
  const uz = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x;
  const tilt = (Math.acos(Math.max(-1, Math.min(1, uz))) * 180) / Math.PI;
  const feet = {};
  for (const [, lb] of entries) {
    if (!/foot/i.test(lb.link.name || '')) continue;
    feet[lb.link.name.replace('foot_', '')] = +(lb.body.position.z * 1000).toFixed(0);
  }
  const zs = Object.values(feet);
  const zmin = Math.min(...zs);
  return { tilt, feet, zmin, stance: zs.filter((z) => z - zmin < 20).length, phase: d.world.gaitPhase ? d.world.gaitPhase() : -1 };
};

const A = ['front_l', 'mid_r', 'rear_l'];
const B = ['front_r', 'mid_l', 'rear_r'];
let maxTilt = 0;
let minFoot = Infinity;
const clearance = { front_l: [], mid_l: [], rear_l: [], front_r: [], mid_r: [], rear_r: [] };
let last = null;
for (let i = 0; i < 90; i++) {
  await page.waitForTimeout(150);
  const s = await page.evaluate(snap);
  maxTilt = Math.max(maxTilt, s.tilt);
  minFoot = Math.min(minFoot, s.zmin);
  // mid-swing of each tripod: phase near 0.25 (A swinging) or 0.75 (B swinging)
  for (const k of Object.keys(clearance)) clearance[k].push(s.feet[k] - s.zmin);
  last = s;
}
const clear = Object.fromEntries(Object.entries(clearance).map(([k, v]) => [k, v.length ? Math.max(...v) : null]));
console.log('CLEARANCE_mm:', JSON.stringify(clear));
console.log('RESULT', JSON.stringify({ maxTilt: +maxTilt.toFixed(1), finalStance: last.stance, finalFeet: last.feet, minFootZ: +minFoot.toFixed(0) }));
await page.screenshot({ path: '/downloads/w38-stage1.png' });
await browser.close();
