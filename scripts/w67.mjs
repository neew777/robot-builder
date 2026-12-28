import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
// crate to about 90 degrees from the start: (0.10, -1.00)
const clickN = async (label, n) => { for (let i = 0; i < n; i++) await page.locator(`button[aria-label="${label}"]`).click(); };
await clickN('crate east', 11);
await clickN('crate south', 3);
await page.waitForTimeout(800);
const input = page.locator('#world-instruction');
await input.fill('go to the crate');
await input.press('Enter');
await page.waitForTimeout(800);
const note = await page.evaluate(() => ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '');
console.log('NOTE', note.slice(0, 100));
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const noteTxt = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
  const m = noteTxt.match(/Target (-?[\d.]+), (-?[\d.]+)/);
  const target = m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  const c0 = w.clock ? w.clock() : 0;
  const out = [];
  let last = -1;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 92000) return res();
      const el = (w.clock ? w.clock() : 0) - c0;
      if (el - last >= 2.5) {
        last = el;
        const f = { x: 0, y: 0, z: 1 }; rb.quaternion.vmult(f, f);
        const yaw = Math.atan2(f.y, f.x);
        const want = target ? Math.atan2(target.y - rb.position.y, target.x - rb.position.x) : 0;
        let err = want - yaw;
        while (err > Math.PI) err -= 2 * Math.PI;
        while (err < -Math.PI) err += 2 * Math.PI;
        out.push({ t: +el.toFixed(1), err: +((err * 180) / Math.PI).toFixed(1),
          yaw: +((yaw * 180) / Math.PI).toFixed(1), x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2),
          dist: target ? +(Math.hypot(rb.position.x - target.x, rb.position.y - target.y) * 100).toFixed(0) : null });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return { target, out };
});
console.log('target', JSON.stringify(res.target));
for (const r of res.out) console.log(`  t=${r.t}s yaw=${r.yaw} err=${r.err} pos=(${r.x},${r.y}) dist=${r.dist}cm`);
await browser.close();
