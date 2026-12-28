import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(800);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
await page.waitForTimeout(1200);
const out = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f); return Math.atan2(f.y, f.x); };
  const results = [];
  for (const stepDeg of [14, 20, 26]) {
    w.setMaxStepDeg(stepDeg);
    w.setTurnBias(1);
    const c0 = w.clock();
    const samples = [];
    let prev = yawOf(), prevT = c0;
    await new Promise((res) => {
      const tick = () => {
        const el = w.clock() - c0;
        const yaw = yawOf();
        let dy = yaw - prev;
        while (dy > Math.PI) dy -= 2 * Math.PI;
        while (dy < -Math.PI) dy += 2 * Math.PI;
        const dt = w.clock() - prevT;
        if (dt > 1e-4) samples.push({ t: el, rate: (dy / dt) * (180 / Math.PI), yaw: (yaw * 180) / Math.PI });
        prev = yaw; prevT = w.clock();
        if (el > 9) return res();
        requestAnimationFrame(tick);
      };
      tick();
    });
    w.setTurnBias(0);
    const yawAtRelease = (yawOf() * 180) / Math.PI;
    const c1 = w.clock();
    await new Promise((res) => {
      const tick = () => { if (w.clock() - c1 > 2) return res(); requestAnimationFrame(tick); };
      tick();
    });
    const yawAfter = (yawOf() * 180) / Math.PI;
    const total = samples[samples.length - 1].yaw - samples[0].yaw;
    const dur = samples[samples.length - 1].t - samples[0].t;
    // sign cleanliness: fraction of samples whose rate has the same sign as the mean
    const mean = total / dur;
    const same = samples.filter((s) => Math.sign(s.rate) === Math.sign(mean)).length / samples.length;
    results.push({ stepDeg, meanRate: +mean.toFixed(2), seconds: +dur.toFixed(1),
      sameSignFraction: +same.toFixed(2), driftAfterRelease: +(yawAfter - yawAtRelease).toFixed(2),
      peakRate: +Math.max(...samples.map((s) => Math.abs(s.rate))).toFixed(1) });
  }
  return results;
});
for (const r of out) console.log(`step ${r.stepDeg} deg/cycle: mean ${r.meanRate} deg/s over ${r.seconds}s | same-sign frames ${(r.sameSignFraction*100).toFixed(0)}% | peak ${r.peakRate} | drift after release ${r.driftAfterRelease} deg`);
await browser.close();
