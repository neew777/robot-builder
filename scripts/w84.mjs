import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(22000);
const sample = async (ms) => page.evaluate(async (dur) => {
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const root = w.bodies.get(byName.get('body')).body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const yaw0 = yawOf();
  w.resetTorquePeak();
  const rows = []; const t0 = performance.now(); let last = -1;
  await new Promise((res) => { const tick = () => {
    if (performance.now() - t0 > dur) return res();
    const c = w.clock ? w.clock() : 0;
    if (c - last >= 1) { last = c; rows.push({ t: +c.toFixed(1), yaw: +(yawOf() - yaw0).toFixed(1),
      pat: +((w.patternHeading() * 180) / Math.PI).toFixed(1), peak: +w.torquePeak().toFixed(2),
      x: +root.position.x.toFixed(2), y: +root.position.y.toFixed(2) }); }
    requestAnimationFrame(tick); }; tick(); });
  return rows;
}, ms);
const stand = await sample(9000);
console.log('STANDING peak=' + Math.max(...stand.map((r) => r.peak)).toFixed(2));
await page.locator('#world-instruction').fill('go to the table');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(600);
const walk = await sample(10000);
console.log('WALKING peak=' + Math.max(...walk.map((r) => r.peak)).toFixed(2));
await page.locator('#world-instruction').fill('go to the corner');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(600);
const turn = await sample(14000);
console.log('TURN peak=' + Math.max(...turn.map((r) => r.peak)).toFixed(2));
for (const r of turn) console.log(` t=${r.t} yaw=${r.yaw} pattern=${r.pat} peak=${r.peak} pos=(${r.x},${r.y})`);
await browser.close();
