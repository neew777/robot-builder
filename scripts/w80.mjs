import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(2500);
await page.locator('#world-instruction').fill('go to the table');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(800);
const r = await page.evaluate(async () => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const body = (n) => { const id = byName.get(n); const e = id && w.bodies.get(id); return e ? e.body : null; };
  const names = (d.project.links || []).map((l) => l.name);
  const root = body('body');
  const fname = names.find((n) => /^foot/i.test(n)) || names.find((n) => /foot/i.test(n));
  const hname = names.find((n) => /^hip/i.test(n)) || names.find((n) => /hip/i.test(n));
  const foot = body(fname), hip = root;
  if (!root || !foot) return { error: 'missing bodies', fname, hname, names: names.filter((n) => /foot|hip/i.test(n)).slice(0, 8) };
  const out = [];
  const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > 16000) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 0.15) {
      last = c;
      const fwd = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(fwd, fwd);
      const th = Math.atan2(fwd.y, fwd.x);
      const dx = foot.position.x - root.position.x, dy = foot.position.y - root.position.y;
      const cth = Math.cos(-th), sth = Math.sin(-th);
      const bx = dx * cth - dy * sth, by = dx * sth + dy * cth;
      const reach = Math.hypot(foot.position.x - hip.position.x, foot.position.y - hip.position.y);
      out.push({ t: +c.toFixed(2), wx: +dx.toFixed(3), wy: +dy.toFixed(3),
        bx: +bx.toFixed(3), by: +by.toFixed(3), reach: +reach.toFixed(3), fz: +(foot.position.z * 1000).toFixed(0) });
    }
    requestAnimationFrame(tick); }; tick(); });
  const reaches = out.map((o) => o.reach);
  return { n: out.length, minReach: Math.min(...reaches), maxReach: Math.max(...reaches), rows: out.filter((_, i) => i % 2 === 0) };
});
if (r.error) console.log('ERR', JSON.stringify(r)); else {
console.log('LEGTRACE minReach', r.minReach, 'maxReach', r.maxReach, 'samples', r.n);
for (const o of r.rows) console.log(` t=${o.t} world=(${o.wx},${o.wy}) body=(${o.bx},${o.by}) reach=${o.reach} fz=${o.fz}`); }
await browser.close();
