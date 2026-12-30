import { chromium } from 'playwright-core';
const size = Number(process.argv[2] || 20);
const maxTrials = Number(process.argv[3] || 2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForFunction(() => window.__rbDebug && window.__rbDebug.world, null, { timeout: 30000 });
await page.evaluate((deg) => window.__rbDebug.world.setMaxStepDeg(deg), size);
const started = Date.now();
for (let i = 0; i < maxTrials; i++) {
  if (Date.now() - started > 85000) break;
  const pre = await page.evaluate(async () => {
    const d = window.__rbDebug, w = d.world;
    const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
    const root = w.bodies.get(byName.get('body')).body;
    w.resetRun();
    await new Promise((res) => { const tick = () => { if (w.clock() >= 5) return res(); requestAnimationFrame(tick); }; tick(); });
    const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f);
    return { t0: w.clock(), yaw0: (Math.atan2(f.y, f.x) * 180) / Math.PI };
  });
  await page.locator('#world-instruction').fill('go to the corner' + ' '.repeat(i + 1));
  await page.locator('#world-instruction').press('Enter');
  const r = await page.evaluate(async (p0) => {
    const d = window.__rbDebug, w = d.world;
    const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
    const root = w.bodies.get(byName.get('body')).body;
    const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
    const tiltOf = () => { const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u); return (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI; };
    let peak = 0, fell = false, yaw = 0, pat = 0;
    await new Promise((res) => { const tick = () => {
      const c = w.clock(); const t = tiltOf();
      peak = Math.max(peak, t); if (t > 60) fell = true;
      yaw = yawOf() - p0.yaw0; pat = (w.patternHeading() * 180) / Math.PI;
      if (c - p0.t0 > 16) return res();
      requestAnimationFrame(tick); }; tick(); });
    return { peak: +peak.toFixed(0), fell, yaw: +yaw.toFixed(1), pat: +pat.toFixed(1) };
  }, pre);
  console.log(`SIZE ${size} trial ${i + 1}: peakTilt=${r.peak} fell=${r.fell} finalYaw=${r.yaw} pattern=${r.pat}`);
}
await browser.close();
