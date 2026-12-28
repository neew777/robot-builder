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
await page.waitForTimeout(1500);
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const y0 = yawOf();
  w.setTurnBias(1);            // known pattern step: +20 deg per cycle
  const c0 = w.clock();
  const rows = [];
  await new Promise((res) => {
    const tick = () => {
      const el = w.clock() - c0;
      if (el > 12) return res();
      rows.push({ t: +el.toFixed(1), yaw: +yawOf().toFixed(1) });
      requestAnimationFrame(tick);
    };
    tick();
  });
  w.setTurnBias(0);
  const y1 = yawOf();
  return { y0: +y0.toFixed(1), y1: +y1.toFixed(1), rows: rows.filter((_, i) => i % 6 === 0) };
});
console.log('ONE CYCLE TEST: forced pattern step +20 deg/cycle, 12 s (about 4.6 cycles)');
console.log('yaw at start', res.y0, '-> at release', res.y1, '=> change', (res.y1 - res.y0).toFixed(1), 'deg');
for (const r of res.rows) console.log(`  t=${r.t}s yaw=${r.yaw}`);
await browser.close();
