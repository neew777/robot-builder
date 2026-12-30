import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForFunction(() => window.__rbDebug && window.__rbDebug.world, null, { timeout: 30000 });
const run = async () => {
  await page.evaluate(() => window.__rbDebug.world.resetRun());
  await page.waitForFunction(() => window.__rbDebug.world.clock() >= 9, null, { timeout: 60000 });
  const t0 = await page.evaluate(() => window.__rbDebug.world.clock());
  await page.locator('#world-instruction').fill('go to the corner');
  await page.locator('#world-instruction').press('Enter');
  const out = await page.evaluate(async (start) => {
    const d = window.__rbDebug, w = d.world;
    const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
    const root = w.bodies.get(byName.get('body')).body;
    const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
    const tiltOf = () => { const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u); return (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI; };
    const rows = []; let next = start + 2;
    await new Promise((res) => { const tick = () => {
      const c = w.clock();
      if (c >= next) { next += 2; rows.push([+(c - start).toFixed(1), +(yawOf()).toFixed(2), +tiltOf().toFixed(1)]); }
      if (c - start > 26) return res();
      requestAnimationFrame(tick); }; tick(); });
    return rows;
  }, t0);
  return { t0: +t0.toFixed(2), out };
};
const a = await run();
console.log('TRIAL1 t0=' + a.t0 + ' ' + JSON.stringify(a.out));
await browser.close();
