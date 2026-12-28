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

const snap = () => {
  const d = window.__rbDebug;
  const w = d.world;
  const entries = [...w.bodies.entries()];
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
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => lb.body.position.z);
  const zmin = Math.min(...feet);
  const stance = feet.filter((z) => z - zmin < 0.02).length;
  const jl = w.joints[0];
  return {
    tilt: +tilt.toFixed(2),
    bodyZ: +rb.position.z.toFixed(3),
    feet: feet.map((z) => +(z * 1000).toFixed(0)),
    stance,
    settings: {
      solverIterations: w.world.solver.iterations,
      worldDt: w.world.dt,
      gravity: w.world.gravity.z,
      bodies: entries.length,
      joints: w.joints.length,
      kp: +jl.kp.toFixed(3),
      kd: +jl.kd.toFixed(3),
      maxTorque: +jl.maxTorque.toFixed(2),
      contactStiffness: w.world.defaultContactMaterial.contactEquationStiffness ?? 'default',
      contactRelaxation: w.world.defaultContactMaterial.contactEquationRelaxation ?? 'default',
      friction: w.world.defaultContactMaterial.friction,
      solverType: w.world.solver.constructor.name,
      solverTolerance: w.world.solver.tolerance,
    },
  };
};

await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1500);
const before = await page.evaluate(snap);
console.log('SETTINGS:', JSON.stringify(before.settings));
// high-rate sample of bodyZ + tilt from t=2s to t=14s
const series = await page.evaluate(async () => {
  const out = [];
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= 12) return res();
      const d = window.__rbDebug; const w = d.world;
      const entries = [...w.bodies.entries()];
      const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
      const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => lb.body.position.z);
      const zmin = Math.min(...feet);
      out.push({ t: +(t + 2).toFixed(3), z: rb.position.z, stance: feet.filter((z) => z - zmin < 0.02).length,
        fx: +rb.position.x.toFixed(4), fy: +rb.position.y.toFixed(4) });
      setTimeout(tick, 25);
    };
    tick();
  });
  return out;
});
console.log('SAMPLES:', series.length);
const zs = series.map((s) => s.z);
console.log('bodyZ min/max/spread mm:', (Math.min(...zs) * 1000).toFixed(1), (Math.max(...zs) * 1000).toFixed(1), ((Math.max(...zs) - Math.min(...zs)) * 1000).toFixed(1));
const xs = series.map((s) => s.fx), ys = series.map((s) => s.fy);
console.log('bodyX drift mm:', ((Math.max(...xs) - Math.min(...xs)) * 1000).toFixed(1), 'bodyY drift mm:', ((Math.max(...ys) - Math.min(...ys)) * 1000).toFixed(1));
// peaks in bodyZ
const peaks = [];
for (let i = 1; i < series.length - 1; i++) {
  if (series[i].z > series[i - 1].z && series[i].z >= series[i + 1].z && series[i].z > (Math.min(...zs) + Math.max(...zs)) / 2) peaks.push(series[i].t);
}
console.log('PEAKS:', peaks.map((p) => p.toFixed(2)).join(' '));
if (peaks.length > 1) {
  const d = []; for (let i = 1; i < peaks.length; i++) d.push(+(peaks[i] - peaks[i - 1]).toFixed(2));
  console.log('PEAK SPACING s:', d.join(' '));
}
const stanceBad = series.filter((s) => s.stance < 6).length;
console.log('samples with <6 feet:', stanceBad, 'of', series.length);
for (let i = 0; i < series.length; i += 20) console.log(`t=${series[i].t} z=${(series[i].z*1000).toFixed(1)}mm x=${(series[i].fx*1000).toFixed(1)} y=${(series[i].fy*1000).toFixed(1)} st=${series[i].stance}`);
await page.screenshot({ path: '/downloads/w41-kd11-wander.png' });
await browser.close();
