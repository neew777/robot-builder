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
const marks = [2, 3, 5, 10, 20, 32];
await page.waitForTimeout(2000);
const t0 = Date.now();
const rows = [];
let next = 0;
while (Date.now() - t0 < 33000) {
  const t = (Date.now() - t0) / 1000;
  if (next < marks.length && t >= marks[next]) {
    const s = await page.evaluate(snap);
    rows.push({ t: marks[next], tilt: s.tilt, stance: s.stance, bodyZ: s.bodyZ });
    next += 1;
  }
  await page.waitForTimeout(200);
}
for (const r of rows) console.log(`t=${r.t}s tilt=${r.tilt} stance=${r.stance}/6 bodyZ=${r.bodyZ}`);
await page.screenshot({ path: '/downloads/w39-stand30.png' });
await browser.close();
