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
const r = await page.evaluate(async () => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const root = w.bodies.get(byName.get('body')).body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const yaw0 = yawOf();
  w.setTarget({ x: 0, y: 1.1 });
  const out = []; const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > 20000) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 1) { last = c;
      out.push({ t: +c.toFixed(1), yaw: +(yawOf() - yaw0).toFixed(1),
        pat: +((w.patternHeading() * 180) / Math.PI).toFixed(1),
        load: +w.torquePeak().toFixed(2) }); }
    requestAnimationFrame(tick); }; tick(); });
  return out;
});
console.log('TURN/PATTERN');
for (const s of r) console.log(` t=${s.t} yaw=${s.yaw} pattern=${s.pat} peakLoad=${s.load}`);
await browser.close();
