import { chromium } from 'playwright-core';
const diffOnly = process.argv[2] === 'diff';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const url = 'http://localhost:4207/index.html?rbdebug=1' + (diffOnly ? '&rbdiffonly=1' : '') + '&v=' + Date.now();
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
const input = page.locator('#world-instruction');
await input.fill('go to the crate');
await input.press('Enter');
await page.waitForTimeout(900);
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const c0 = w.clock ? w.clock() : 0;
  const rows = [];
  let last = -1;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 42000) return res();
      const el = (w.clock ? w.clock() : 0) - c0;
      if (el - last >= 1) {
        last = el;
        const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f);
        rows.push({ t: +el.toFixed(1), yaw: +((Math.atan2(f.y, f.x) * 180) / Math.PI).toFixed(1),
          x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2) });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return rows;
});
console.log(diffOnly ? 'DIFFERENTIAL STRIDE ONLY (yaw torque off)' : 'DIFFERENTIAL + YAW TORQUE');
let maxRate = 0, rateAt = 0;
for (let i = 1; i < res.length; i++) {
  const rate = Math.abs(res[i].yaw - res[i - 1].yaw) / Math.max(res[i].t - res[i - 1].t, 0.001);
  if (rate > maxRate) { maxRate = rate; rateAt = res[i].t; }
}
for (const r of res) console.log(`  t=${r.t}s yaw=${r.yaw} pos=(${r.x},${r.y})`);
console.log(`MAX YAW RATE ${maxRate.toFixed(2)} deg/s at t=${rateAt}s; target heading -144 deg`);
await browser.close();
