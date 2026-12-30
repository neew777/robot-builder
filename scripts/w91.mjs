import { chromium } from 'playwright-core';
// Omnidirectional translation test: command a point straight along one world axis
// from the start pose and measure how far the body actually travels along that
// axis, how far it drifts off it, whether it holds its heading, and whether it
// stays upright. No turn is commanded (setTarget does not set a heading).
const dirs = { px: [1.0, 0], py: [0, 1.0], nx: [-1.0, 0], ny: [0, -1.0] };
const dir = process.argv[2] || 'px';
const trials = Number(process.argv[3] || 1);
const extra = process.argv[4] || '';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
for (let i = 0; i < trials; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const rot = extra.includes('rotoff') ? '' : '&rbrot=1';
  await page.goto('http://localhost:4207/index.html?rbdebug=1' + rot + extra + '&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
  await page.waitForTimeout(500);
  await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
  await page.waitForFunction(() => window.__rbDebug && window.__rbDebug.world, null, { timeout: 30000 });
  const usePanel = dir === 'table' || dir === 'corner';
  const [dx, dy] = usePanel ? [0, 0] : dirs[dir];
  if (usePanel) {
    await page.locator('#world-instruction').fill(dir === 'table' ? 'go to the table' : 'go to the corner');
    await page.locator('#world-instruction').press('Enter');
  }
  const r = await page.evaluate(async ([dx, dy]) => {
    const d = window.__rbDebug, w = d.world;
    const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
    const root = w.bodies.get(byName.get('body')).body;
    const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
    const tiltOf = () => { const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u); return (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI; };
    await new Promise((res) => { const tick = () => { if (w.clock() >= 5) return res(); requestAnimationFrame(tick); }; tick(); });
    const p0 = { x: root.position.x, y: root.position.y }; const yaw0 = yawOf(); const t0 = w.clock();
    if (!window.__rbPanelDir) w.setTarget({ x: p0.x + dx, y: p0.y + dy });
    let peak = 0, fell = false;
    await new Promise((res) => { const tick = () => {
      const t = tiltOf(); peak = Math.max(peak, t); if (t > 60) fell = true;
      if (w.clock() - t0 > 25) return res();
      requestAnimationFrame(tick); }; tick(); });
    const ex = root.position.x - p0.x, ey = root.position.y - p0.y;
    const panel = !dx && !dy;
    const along = panel ? Math.hypot(ex, ey) : ex * dx + ey * dy;
    const across = panel ? 0 : Math.abs(-ex * dy + ey * dx);
    const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').join(' ')).slice(0, 120);
    const bearing = (Math.atan2(ey, ex) * 180) / Math.PI;
    return { bearing: +bearing.toFixed(0), yaw0: +yaw0.toFixed(0), note, alongCm: +(along * 100).toFixed(0), acrossCm: +(across * 100).toFixed(0),
      driftPct: +(across / Math.max(1e-6, Math.abs(along)) * 100).toFixed(0),
      peak: +peak.toFixed(0), fell, yawChange: +(yawOf() - yaw0).toFixed(0), simS: +(w.clock() - t0).toFixed(1) };
  }, [dx, dy]);
  console.log(`NOTE ${r.note}`); console.log(`BEARING ${r.bearing} yaw0=${r.yaw0} commanded=${Math.atan2(dy, dx) * 180 / Math.PI | 0}`); console.log(`DIR ${dir} trial ${i + 1}: along=${r.alongCm}cm across=${r.acrossCm}cm drift=${r.driftPct}% peakTilt=${r.peak} fell=${r.fell} yawChange=${r.yawChange} simS=${r.simS}`);
  await ctx.close();
}
await browser.close();
