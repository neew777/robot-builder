import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(5000);
await page.locator('#world-instruction').fill(process.argv[2] || 'go to the corner');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(600);
const rows = await page.evaluate(async (dur) => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const root = w.bodies.get(byName.get('body')).body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const yaw0 = yawOf(); const out = []; const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > dur) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 1) { last = c;
      const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u);
      const tilt = (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI;
      out.push({ t: +c.toFixed(1), yaw: +(yawOf() - yaw0).toFixed(1),
        pat: +((w.patternHeading() * 180) / Math.PI).toFixed(1), tilt: +tilt.toFixed(0),
        x: +root.position.x.toFixed(2), y: +root.position.y.toFixed(2) }); }
    requestAnimationFrame(tick); }; tick(); });
  return out;
}, 62000);
const tilts = rows.map((r) => r.tilt);
const fell = tilts.some((t) => t > 60);
const after10 = rows.filter((r) => r.t > 10).map((r) => r.tilt);
console.log('SUMMARY peakTilt=' + Math.max(...tilts) + ' tiltAfter10s=' + Math.max(...(after10.length ? after10 : [0])) +
  ' fell=' + fell + ' finalYaw=' + rows[rows.length - 1].yaw + ' finalPattern=' + rows[rows.length - 1].pat);
for (const r of rows) console.log(` t=${r.t} yaw=${r.yaw} pattern=${r.pat} tilt=${r.tilt}`);
await browser.close();
