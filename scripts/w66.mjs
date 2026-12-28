import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1000);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
await page.waitForTimeout(2000);
const rows = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const out = [];
  const c0 = w.clock ? w.clock() : 0;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f); return Math.atan2(f.y, f.x); };
  let prevYaw = yawOf(), prevT = 0;
  let stepApplied = false;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      const el = (w.clock ? w.clock() : 0) - c0;
      if (performance.now() - t0 > 32000) return res();
      if (!stepApplied) { w.setTurnBias(0.5); stepApplied = true; }
      if (el > 10 && w.__cleared !== true) { w.setTurnBias(0); w.__cleared = true; }
      const yaw = yawOf();
      let dy = yaw - prevYaw;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const dt = el - prevT;
      if (dt > 1e-4) out.push({ t: +el.toFixed(2), rate: +((dy / dt) * (180 / Math.PI)).toFixed(1), yaw: +((yaw * 180) / Math.PI).toFixed(1) });
      prevYaw = yaw; prevT = el;
      requestAnimationFrame(tick);
    };
    tick();
  });
  return out;
});
const step = rows.filter((r) => r.t > 0.3 && r.t <= 10);
const after = rows.filter((r) => r.t > 10.3);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(a.length, 1);
const tail = step.filter((r) => r.t > 7);
const steady = mean(tail.map((r) => r.rate));
const peak = Math.max(...step.map((r) => Math.abs(r.rate)));
const first90 = step.find((r) => Math.abs(r.rate) >= Math.abs(steady) * 0.9);
console.log('OPEN LOOP, bias 0.5, period 2.6, full size');
console.log('  samples', rows.length);
console.log('  steady yaw rate', steady.toFixed(2), 'deg/s');
console.log('  peak |rate|', peak.toFixed(2), 'deg/s; overshoot', (((peak / Math.abs(steady)) - 1) * 100).toFixed(0) + '%');
console.log('  rise to 90% at', first90 ? first90.t + ' s' : 'never');
console.log('  rate after the command returns to zero (mean 10.3 s on):', mean(after.map((r) => r.rate)).toFixed(2), 'deg/s');
for (let i = 0; i < rows.length; i += Math.max(1, Math.floor(rows.length / 18))) console.log(`   t=${rows[i].t}s rate=${rows[i].rate} yaw=${rows[i].yaw}`);
await browser.close();
