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
  const id = byName.get('body'); const root = w.bodies.get(id).body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const yaw0 = yawOf();
  w.setTarget({ x: 0, y: 1.1 });
  const trace = []; const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > 95000) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 2) { last = c; trace.push({ t: +c.toFixed(1), yaw: +(yawOf() - yaw0).toFixed(1), x: +root.position.x.toFixed(2), y: +root.position.y.toFixed(2) }); }
    requestAnimationFrame(tick); }; tick(); });
  return { yaw0: +yaw0.toFixed(1), trace, note: ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').join(' | ')).slice(0, 200) };
});
console.log('TURN90 yaw0', r.yaw0);
for (const s of r.trace) console.log(` t=${s.t} yaw=${s.yaw} pos=(${s.x},${s.y})`);
console.log('NOTE', r.note);
await browser.close();
