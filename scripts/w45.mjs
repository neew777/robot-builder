import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1200);

// stage one numbers on the sliders: 5 deg lift, 11 deg stride
const setSlider = async (max, value) => {
  await page.evaluate(([m, v]) => {
    const el = [...document.querySelectorAll('input[type=range]')].find((e) => e.max === m);
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, [max, value]);
};
await setSlider('60', 5);   // lift
await setSlider('90', 11);   // stride
await page.waitForTimeout(300);
const shown = await page.evaluate(() => [...document.querySelectorAll('input[type=range]')]
  .filter((e) => e.max === '60' || e.max === '90' || e.max === '2000').map((e) => `${e.max}=${e.value}`));
console.log('SLIDERS', JSON.stringify(shown));

await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
await page.waitForTimeout(500);
const pushBox = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');

const snap = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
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
    feet[lb.link.name.replace('foot_', '')] = +(lb.body.position.z * 1000).toFixed(1);
  }
  const zmin = Math.min(...Object.values(feet));
  return { tilt: +tilt.toFixed(2), feet, zmin: +zmin.toFixed(1),
    stance: Object.values(feet).filter((z) => z - zmin < 20).length,
    x: +rb.position.x.toFixed(4), y: +rb.position.y.toFixed(4), z: +rb.position.z.toFixed(4) };
};

const run = async (label, pushOn, seconds) => {
  if (pushOn) await pushBox.check(); else await pushBox.uncheck();
  await page.waitForTimeout(1500);
  const start = await page.evaluate(snap);
  const clearance = { front_l: [], mid_l: [], rear_l: [], front_r: [], mid_r: [], rear_r: [] };
  let maxTilt = 0, minFoot = Infinity, badStance = 0, n = 0, maxZ = 0, minZ = Infinity;
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) {
    const s = await page.evaluate(snap);
    n += 1;
    maxTilt = Math.max(maxTilt, s.tilt);
    minFoot = Math.min(minFoot, s.zmin);
    maxZ = Math.max(maxZ, s.z); minZ = Math.min(minZ, s.z);
    if (s.stance < 6) badStance += 1;
    for (const k of Object.keys(clearance)) clearance[k].push(s.feet[k] - s.zmin);
    await page.waitForTimeout(90);
  }
  const end = await page.evaluate(snap);
  const clear = Object.fromEntries(Object.entries(clearance).map(([k, v]) => [k, Math.max(...v).toFixed(1)]));
  console.log(`--- ${label} (push ${pushOn ? 'on' : 'off'}) samples=${n}`);
  console.log('CLEARANCE_mm', JSON.stringify(clear));
  console.log('maxTilt', maxTilt.toFixed(2), 'badStanceSamples', badStance, '/', n);
  console.log('dx', ((end.x - start.x) * 1000).toFixed(0), 'mm  dy', ((end.y - start.y) * 1000).toFixed(0), 'mm  bodyZ', (minZ*1000).toFixed(0), '-', (maxZ*1000).toFixed(0), 'mm');
  console.log('endStance', end.stance, 'endFeet', JSON.stringify(end.feet), 'minFootZ', minFoot.toFixed(1));
  await page.screenshot({ path: `/downloads/w45-${pushOn ? 'push' : 'inplace'}.png` });
  return { clear, maxTilt: +maxTilt.toFixed(2), badStance, dx: +((end.x - start.x) * 1000).toFixed(0), dy: +((end.y - start.y) * 1000).toFixed(0), endStance: end.stance };
};

const a = await run('stage one, step in place', false, 15);
const b = await run('stage one, push on', true, 15);
console.log('SUMMARY', JSON.stringify({ a, b }));
await browser.close();
