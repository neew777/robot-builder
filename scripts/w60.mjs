import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
const clickN = async (label, n) => { for (let i = 0; i < n; i++) await page.locator(`button[aria-label="${label}"]`).click(); };
await clickN('crate east', 16);
await clickN('crate north', 2);
await page.waitForTimeout(1200);
const room = await page.evaluate(() => {
  const d = window.__rbDebug;
  return d ? 'debug-ready' : 'no-debug';
});
const input = page.locator('#world-instruction');
await input.fill('go to the corner');
await input.press('Enter');
await page.waitForTimeout(1200);
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const out = [];
  const c0 = w.clock ? w.clock() : 0;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 98000) return res();
      const el = (w.clock ? w.clock() : 0) - c0;
      if (!out.length || el - out[out.length - 1].t >= 6) {
        const ri = w.routeInfo ? w.routeInfo() : null;
        const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
        const fw = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(fw, fw);
        const yawDeg = +((Math.atan2(fw.y, fw.x) * 180) / Math.PI).toFixed(0);
        out.push({ note: note.slice(0, 60), yaw: yawDeg, t: +el.toFixed(0), x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2),
          route: ri ? { points: ri.points, index: ri.index, around: ri.around } : null,
          rec: w.recovering && w.recovering() ? 1 : 0 });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return { room: [], out };
});

for (const r of res.out) console.log(`t=${r.t}s pos=(${r.x},${r.y}) yaw=${r.yaw} rec=${r.rec} route=${JSON.stringify(r.route)}`);
console.log('NOTE', res.out.length ? res.out[0].note : '');
await browser.close();
