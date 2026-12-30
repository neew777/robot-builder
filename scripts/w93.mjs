import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rotoff=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(500);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForFunction(() => window.__rbDebug && window.__rbDebug.world, null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.locator('#world-instruction').fill('go to the corner');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(1000);
const rows0 = await page.evaluate(async () => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const b = (n) => w.bodies.get(byName.get(n)).body;
  const foot = b('foot_front_l'), body = b('body');
  const rows = []; const t0 = w.clock();
  await new Promise((res) => { const tick = () => {
    const c = w.clock();
    rows.push({ t: +(c - t0).toFixed(2),
      fx: +(foot.position.x * 1000).toFixed(1), fy: +(foot.position.y * 1000).toFixed(1),
      fz: +(foot.position.z * 1000).toFixed(1),
      bx: +(body.position.x * 1000).toFixed(1), by: +(body.position.y * 1000).toFixed(1) });
    if (c - t0 > 7) return res();
    requestAnimationFrame(tick); }; tick(); });
  return rows;
});
const r = rows0;
// classify stance: foot z below 20 mm
const stances = []; let cur = null;
for (const rr of r) {
  const r2 = rr;
  const planted = r2.fz < 20;
  if (planted && !cur) cur = { start: r2, pts: [r2] };
  else if (planted && cur) cur.pts.push(r2);
  else if (!planted && cur) { cur.end = r2; stances.push(cur); cur = null; }
}
if (cur) stances.push(cur);
console.log('SAMPLES ' + r.length + ' span=' + (r[r.length - 1].t) + 's');
for (const s of stances) {
  const f = s.pts[0], l = s.pts[s.pts.length - 1];
  const travel = Math.hypot(l.fx - f.fx, l.fy - f.fy);
  const bodyAdv = Math.hypot(l.bx - f.bx, l.by - f.by);
  console.log(`STANCE ${f.t}->${l.t}s footWorldTravel=${travel.toFixed(0)}mm bodyAdvance=${bodyAdv.toFixed(0)}mm samples=${s.pts.length}`);
}
const b0 = r[0], bN = r[r.length - 1];
console.log(`BODY total=${Math.hypot(bN.bx - b0.bx, bN.by - b0.by).toFixed(0)}mm over ${(bN.t - b0.t).toFixed(1)}s = ${(Math.hypot(bN.bx - b0.bx, bN.by - b0.by) / (bN.t - b0.t)).toFixed(1)}mm/s`);
await browser.close();
