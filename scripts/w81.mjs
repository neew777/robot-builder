import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
const url = process.argv[2] === 'off' ? 'index.html?rbdebug=1&v=' : 'index.html?rbdebug=1&rbrot=1&v=';
await page.goto('http://localhost:4207/' + url + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(2500);
const r = await page.evaluate(async () => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const body = (n) => { const id = byName.get(n); const e = id && w.bodies.get(id); return e ? e.body : null; };
  const root = body('body'), foot = body('foot_front_l');
  w.setTarget({ x: 1.1, y: 0 }); // dead ahead: the robot starts at the room centre facing +X
  const samples = [];
  const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > 16000) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 0.5) {
      last = c;
      const fwd = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(fwd, fwd);
      const th = Math.atan2(fwd.y, fwd.x);
      const dx = foot.position.x - root.position.x, dy = foot.position.y - root.position.y;
      const cth = Math.cos(-th), sth = Math.sin(-th);
      const bx = dx * cth - dy * sth, by = dx * sth + dy * cth;
      samples.push({ t: +c.toFixed(1), ang: +((Math.atan2(by, bx) * 180) / Math.PI).toFixed(1),
        reach: +Math.hypot(bx, by).toFixed(3), yaw: +((th * 180) / Math.PI).toFixed(1),
        x: +root.position.x.toFixed(2), y: +root.position.y.toFixed(2) });
    }
    requestAnimationFrame(tick); }; tick(); });
  const angs = samples.map((s) => s.ang), rs = samples.map((s) => s.reach);
  return { first: samples[0], last: samples[samples.length - 1],
    angDrift: +(samples[samples.length - 1].ang - samples[0].ang).toFixed(1),
    reachMin: Math.min(...rs), reachMax: Math.max(...rs) };
});
console.log('STRAIGHT', JSON.stringify(r));
await browser.close();
