import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 160)));
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(5000);
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const links = (d.project && d.project.links) || [];
  const byId = new Map(links.map((l) => [l.id, l]));
  const feet = []; let mass = 0, root = null;
  for (const [id, e] of w.bodies.entries()) {
    const l = byId.get(id) || {};
    const n = l.name || '';
    if (/foot/i.test(n)) feet.push({ n, x: e.body.position.x, y: e.body.position.y, z: e.body.position.z });
    if (e.body.mass) mass += e.body.mass;
    if (id === d.project.rootLinkId) root = e.body;
  }
  const up = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(up, up);
  const tilt0 = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
  let widest = 0, pair = '';
  for (let i = 0; i < feet.length; i++) for (let j = i + 1; j < feet.length; j++) {
    const dd = Math.hypot(feet[i].x - feet[j].x, feet[i].y - feet[j].y);
    if (dd > widest) { widest = dd; pair = feet[i].n + '/' + feet[j].n; }
  }
  const xs = feet.map((f) => f.x), ys = feet.map((f) => f.y), zs = feet.map((f) => f.z);
  const geo = {
    feet: feet.length, mass: +mass.toFixed(2),
    widestMm: +(widest * 1000).toFixed(0), widestPair: pair,
    spanXmm: +((Math.max(...xs) - Math.min(...xs)) * 1000).toFixed(0),
    spanYmm: +((Math.max(...ys) - Math.min(...ys)) * 1000).toFixed(0),
    bodyHeightMm: +((root.position.z - Math.min(...zs)) * 1000).toFixed(0),
    tilt0: +tilt0.toFixed(1),
    footZmm: zs.map((z) => +(z * 1000).toFixed(0)),
  };
  // stand test: 10 simulated seconds of nothing
  const c0 = w.clock ? w.clock() : 0; const p0 = { x: root.position.x, y: root.position.y };
  let maxTilt = tilt0, minZ = 1e9, maxZ = -1e9;
  await new Promise((res2) => { const t0 = performance.now();
    const tick = () => {
      if (performance.now() - t0 > 30000) return res2();
      const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u);
      maxTilt = Math.max(maxTilt, (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI);
      minZ = Math.min(minZ, root.position.z); maxZ = Math.max(maxZ, root.position.z);
      requestAnimationFrame(tick);
    }; tick(); });
  const c1 = w.clock ? w.clock() : 0;
  geo.standSimSeconds = +(c1 - c0).toFixed(1);
  geo.standDriftMm = +(Math.hypot(root.position.x - p0.x, root.position.y - p0.y) * 1000).toFixed(0);
  geo.standMaxTilt = +maxTilt.toFixed(1);
  geo.bodyBobMm = +((maxZ - minZ) * 1000).toFixed(0);
  geo.finalNote = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').join(' | ')).slice(0, 160);
  return geo;
});
console.log('REST+STAND', JSON.stringify(res));
await browser.close();
