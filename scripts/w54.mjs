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
await page.waitForTimeout(1500);
const rows = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const out = [];
  const t0 = performance.now();
  const c0 = w.clock ? w.clock() : 0;
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 22000) return res();
      const q = rb.quaternion;
      const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      const fwd = { x: 0, y: 0, z: 1 }; q.vmult(fwd, fwd);
      out.push({ t: +((w.clock ? w.clock() : 0) - c0).toFixed(2),
        tilt: +((Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI).toFixed(2),
        pitch: +((Math.atan2(-up.x, up.z) * 180) / Math.PI).toFixed(2),
        roll: +((Math.atan2(up.y, up.z) * 180) / Math.PI).toFixed(2),
        yaw: +((Math.atan2(fwd.y, fwd.x) * 180) / Math.PI).toFixed(1),
        x: +(rb.position.x * 1000).toFixed(0), y: +(rb.position.y * 1000).toFixed(0), z: +(rb.position.z * 1000).toFixed(1) });
      requestAnimationFrame(tick);
    };
    tick();
  });
  return out;
});
console.log('samples', rows.length);
const step = Math.max(1, Math.floor(rows.length / 16));
for (let i = 0; i < rows.length; i += step) {
  const r = rows[i];
  console.log(`t=${r.t}s tilt=${r.tilt} pitch=${r.pitch} roll=${r.roll} yaw=${r.yaw} pos=(${r.x},${r.y}) z=${r.z}`);
}
console.log('LAST', JSON.stringify(rows[rows.length - 1]));
await browser.close();
