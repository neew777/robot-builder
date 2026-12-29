import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(2500);
await page.locator('#world-instruction').fill('go to the corner');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(800);
const r = await page.evaluate(async () => {
  const d = window.__rbDebug, w = d.world;
  const links = d.project.links || []; const byId = new Map(links.map((l) => [l.id, l]));
  const feet = [];
  for (const [id, e] of w.bodies.entries()) { const n = (byId.get(id) || {}).name || ''; if (/foot/i.test(n)) feet.push({ n, b: e.body }); }
  const peak = {}; const minZ = {}; const floorZ = {};
  const t0 = performance.now();
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > 20000) return res();
    for (const f of feet) {
      const z = f.b.position.z;
      peak[f.n] = Math.max(peak[f.n] ?? -1, z);
      minZ[f.n] = Math.min(minZ[f.n] ?? 1e9, z);
    }
    requestAnimationFrame(tick); }; tick(); });
  const out = feet.map((f) => ({ n: f.n, peakMm: +(peak[f.n] * 1000).toFixed(0), minMm: +(minZ[f.n] * 1000).toFixed(0) }));
  const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').join(' | ')).slice(0, 160);
  return { feet: out, simSeconds: w.clock ? +w.clock().toFixed(1) : null,
    halted: w.stuck ? String(w.stuck()) : 'n/a', note };
});
console.log('CLEARANCE', JSON.stringify(r));
await browser.close();
