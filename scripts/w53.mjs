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
await page.waitForTimeout(800);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
await page.waitForTimeout(800);

const setGait = async (front, mid, rear, period) => {
  await page.evaluate(([f, m, r, p]) => {
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const inputs = [...document.querySelectorAll('.leg-lift input')];
    const order = ['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'];
    const val = { front_l: f, mid_l: m, rear_l: r, front_r: f, mid_r: m, rear_r: r };
    inputs.forEach((el, i) => set(el, val[order[i]]));
    const cyc = [...document.querySelectorAll('input[type=range]')].find((e) => Number(e.max) >= 3000);
    if (cyc) set(cyc, p);
  }, [front, mid, rear, period]);
  await page.waitForTimeout(900);
};

const measure = async (seconds) => page.evaluate(async (secs) => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || ''));
  const clear = {}; for (const [, lb] of feet) clear[lb.link.name.replace('foot_', '')] = -Infinity;
  let maxTilt = 0, minDown = 6, zMin = Infinity, zMax = -Infinity, frames = 0;
  const start = { x: rb.position.x, y: rb.position.y };
  const c0 = w.clock ? w.clock() : 0;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > secs * 1000) return res();
      const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      maxTilt = Math.max(maxTilt, (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI);
      const zs = feet.map(([, lb]) => lb.body.position.z);
      const zmin = Math.min(...zs);
      const down = w.world.contacts.reduce((n, c) => {
        const other = c.bi === w.ground ? c.bj : c.bj === w.ground ? c.bi : null;
        if (!other) return n;
        return feet.some(([, lb]) => lb.body.id === other) ? n + 1 : n;
      }, 0);
      minDown = Math.min(minDown, down);
      feet.forEach(([, lb], i) => { const k = lb.link.name.replace('foot_', ''); clear[k] = Math.max(clear[k], (zs[i] - zmin) * 1000); });
      zMin = Math.min(zMin, rb.position.z); zMax = Math.max(zMax, rb.position.z);
      frames += 1;
      requestAnimationFrame(tick);
    };
    tick();
  });
  const c1 = w.clock ? w.clock() : 1;
  const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f);
  const dx = rb.position.x - start.x, dy = rb.position.y - start.y;
  const forward = dx * f.x + dy * f.y, lateral = -dx * f.y + dy * f.x;
  const dt = Math.max(c1 - c0, 1e-3);
  return { clear: Object.fromEntries(Object.entries(clear).map(([k, v]) => [k, +v.toFixed(1)])),
    maxTilt: +maxTilt.toFixed(2), minDown, frames, simSeconds: +dt.toFixed(2),
    forward: +(forward * 1000).toFixed(0), lateral: +(lateral * 1000).toFixed(0),
    speed: +((forward / dt) * 1000).toFixed(1), bodyZ: [+(zMin * 1000).toFixed(1), +(zMax * 1000).toFixed(1)] };
}, seconds);

const configs = process.argv.slice(2).map((a) => a.split(',').map(Number));
for (const [front, mid, rear, period] of configs) {
  await setGait(front, mid, rear, period);
  await page.waitForTimeout(6000);
  const r = await measure(20);
  console.log(`lift f${front} m${mid} r${rear} period ${period}: speed ${r.speed} mm/s | tilt ${r.maxTilt} | minFeet ${r.minDown} | clear ${JSON.stringify(r.clear)} | fwd ${r.forward} lat ${r.lateral} | sim ${r.simSeconds}s | bodyZ ${JSON.stringify(r.bodyZ)}`);
}
await browser.close();
