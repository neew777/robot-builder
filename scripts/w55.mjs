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
await page.waitForTimeout(900);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
await page.waitForTimeout(2000);
const data = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  // WAVE order: leg i swings while (phase + i/6) % 1 < 1/6
  const WAVE = ['front_l', 'mid_r', 'rear_l', 'front_r', 'mid_l', 'rear_r'];
  const legAt = (phase) => {
    for (let i = 0; i < 6; i++) {
      const lp = (phase + i / 6) % 1;
      if (lp < 1 / 6) return WAVE[i];
    }
    return '?';
  };
  const rows = [];
  const t0 = performance.now();
  let prevSixth = -1, cycle = -1;
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 34000) return res();
      const q = rb.quaternion;
      const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      const pitch = (Math.atan2(-up.x, up.z) * 180) / Math.PI;
      const phase = w.gaitPhase ? w.gaitPhase() : 0;
      const sixth = Math.floor(phase * 6) % 6;
      if (sixth !== prevSixth) {
        if (prevSixth === 5 && sixth === 0) cycle += 1;
        rows.push({ cycle, sixth, phase: +phase.toFixed(3), leg: legAt(phase), pitch: +pitch.toFixed(2),
          t: +(w.clock ? w.clock() : 0).toFixed(2) });
        prevSixth = sixth;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return rows;
});
console.log('boundaries recorded', data.length);
for (const r of data) console.log(`cycle ${r.cycle} sixth ${r.sixth} phase ${r.phase} leg starting ${r.leg.padEnd(8)} pitch ${r.pitch}`);
const bySixth = {};
for (const r of data) { (bySixth[r.sixth] ||= []).push(r.pitch); }
console.log('MEAN BY SIXTH');
for (const k of Object.keys(bySixth).sort()) {
  const v = bySixth[k];
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  console.log(` sixth ${k} (${['front_l','rear_r','mid_l','front_r','rear_l','mid_r'][k]} starts): mean ${mean.toFixed(2)} from ${v.map((x) => x.toFixed(1)).join(', ')}`);
}
const all = data.map((r) => r.pitch);
console.log('pitch range over the run', Math.min(...all).toFixed(2), 'to', Math.max(...all).toFixed(2));
await browser.close();
