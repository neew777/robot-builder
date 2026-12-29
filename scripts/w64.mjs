import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(2500);
await page.waitForTimeout(400);
// crate from (-0.95,-0.7) to (0.60,0.40): between the robot and the table
const clickN = async (label, n) => { for (let i = 0; i < n; i++) await page.locator(`button[aria-label="${label}"]`).click(); };
const mode = process.argv[2] || 'gate';
if (mode === 'gate') {
  await clickN('crate east', 16);
  await clickN('crate north', 11);
} else if (mode === 'corner') {
  await clickN('crate east', 16);
  await clickN('crate north', 2);
}
await page.waitForTimeout(1200);
const input = page.locator('#world-instruction');
await input.fill(mode === 'corner' ? 'go to the corner' : 'go to the table');
await input.press('Enter');
await page.waitForTimeout(900);
const note = await page.evaluate(() => ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '');
console.log('NOTE', note.slice(0, 110));
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const noteTxt = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
  const m = noteTxt.match(/Target (-?[\d.]+), (-?[\d.]+)/);
  const target = m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  const c0 = w.clock ? w.clock() : 0;
  let maxTilt = 0, recovers = 0, wasRec = false, minDist = Infinity, arrivedAt = null, stuck = null;
  const rows = [];
  let last = -1;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 95000) return res();
      const el = (w.clock ? w.clock() : 0) - c0;
      const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      maxTilt = Math.max(maxTilt, (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI);
      const rec = w.recovering ? w.recovering() : false;
      if (rec && !wasRec) recovers += 1; wasRec = rec;
      if (w.stuck && w.stuck()) stuck = w.stuck();
      if (target) {
        const dist = Math.hypot(rb.position.x - target.x, rb.position.y - target.y);
        minDist = Math.min(minDist, dist);
        if (arrivedAt === null && dist < 0.16) arrivedAt = el;
      }
      if (el - last >= 5) {
        last = el;
        rows.push({ t: +el.toFixed(0), x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2),
          d: target ? +(Math.hypot(rb.position.x - target.x, rb.position.y - target.y) * 100).toFixed(0) : null,
          rec: rec ? 1 : 0, replans: w.replanCount ? w.replanCount() : -1 });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return { simSeconds: +((w.clock ? w.clock() : 0) - c0).toFixed(1), target,
    minDistCm: +(minDist * 100).toFixed(1), arrivedAt: arrivedAt === null ? null : +arrivedAt.toFixed(1),
    maxTilt: +maxTilt.toFixed(1), recovers, replans: w.replanCount ? w.replanCount() : -1, stuck, rows };
});
console.log('GATE', JSON.stringify({ ...res, rows: undefined }));
for (const r of res.rows) console.log(`  t=${r.t}s pos=(${r.x},${r.y}) dist=${r.d}cm rec=${r.rec} replans=${r.replans}`);
await page.screenshot({ path: '/downloads/w64-gate.png' });
await browser.close();
