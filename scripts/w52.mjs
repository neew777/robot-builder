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
await page.waitForTimeout(1000);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
const pushBox = page.locator('label.toggle', { hasText: 'drag the body forward' }).locator('input');
console.log('push default checked?', await pushBox.isChecked());
await page.waitForTimeout(1200);
const periods = process.argv.slice(2).map(Number);
const out = [];
for (const period of periods) {
  await page.evaluate((p) => {
    const el = [...document.querySelectorAll('input[type=range]')].find((e) => Number(e.max) >= 3000);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(p));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, period);
  await page.waitForTimeout(1500);
  const res = await page.evaluate(async () => {
    const d = window.__rbDebug; const w = d.world;
    const entries = [...w.bodies.entries()];
    const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
    const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || ''));
    const clear = {}; for (const [, lb] of feet) clear[lb.link.name.replace('foot_', '')] = -Infinity;
    let maxTilt = 0, minDown = 6, zMin = Infinity, zMax = -Infinity;
    const start = { x: rb.position.x, y: rb.position.y };
    const speeds = [];
    const t0 = performance.now();
    await new Promise((res) => {
      const tick = () => {
        if (performance.now() - t0 > 14000) return res();
        const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
        maxTilt = Math.max(maxTilt, (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI);
        const zs = feet.map(([, lb]) => lb.body.position.z);
        const zmin = Math.min(...zs);
        const down = zs.filter((z) => z - zmin < 0.02).length;
        minDown = Math.min(minDown, down);
        feet.forEach(([, lb], i) => { const k = lb.link.name.replace('foot_', ''); clear[k] = Math.max(clear[k], (zs[i] - zmin) * 1000); });
        zMin = Math.min(zMin, rb.position.z); zMax = Math.max(zMax, rb.position.z);
        const f = { x: 0, y: 0, z: 1 }; q.vmult(f, f);
        speeds.push(rb.velocity.x * f.x + rb.velocity.y * f.y);
        requestAnimationFrame(tick);
      };
      tick();
    });
    const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f);
    const dx = rb.position.x - start.x, dy = rb.position.y - start.y;
    const forward = dx * f.x + dy * f.y;
    const lateral = -dx * f.y + dy * f.x;
    return { clear: Object.fromEntries(Object.entries(clear).map(([k, v]) => [k, +v.toFixed(1)])),
      maxTilt: +maxTilt.toFixed(2), minDown, bodyZ: [+(zMin * 1000).toFixed(1), +(zMax * 1000).toFixed(1)],
      forward: +(forward * 1000).toFixed(0), lateral: +(lateral * 1000).toFixed(0),
      simSeconds: speeds.length,
      speed: +(((speeds.slice(Math.floor(speeds.length * 0.2)).reduce((a, b) => a + b, 0)) /
        Math.max(speeds.length - Math.floor(speeds.length * 0.2), 1)) * 1000).toFixed(1) };
  });
  console.log(`PERIOD ${period} ms -> speed ${res.speed} mm/s, tilt max ${res.maxTilt}, min feet down ${res.minDown}, forward ${res.forward} mm, lateral ${res.lateral} mm, sim ${res.simSeconds}s, bodyZ ${JSON.stringify(res.bodyZ)}`);
  console.log('   clearance', JSON.stringify(res.clear));
  out.push({ period, ...res });
}
console.log('TABLE', JSON.stringify(out));
await browser.close();
