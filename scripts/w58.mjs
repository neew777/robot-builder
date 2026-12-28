import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);

const ask = async (text) => {
  const input = page.locator('#world-instruction');
  await input.fill(text);
  await input.press('Enter');
  await page.waitForTimeout(900);
  const note = await page.evaluate(() => ([...document.querySelectorAll('p.field-note')]
    .map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '');
  console.log(`ASK "${text}" -> ${note.slice(0, 120)}`);
};

const trace = async (seconds) => page.evaluate(async (secs) => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
  const m = note.match(/Target (-?[\d.]+), (-?[\d.]+)/);
  const target = m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  const c0 = w.clock ? w.clock() : 0;
  const out = [];
  let maxTilt = 0, bumpNames = [], recovers = 0, wasRec = false, minDist = Infinity, last = -1;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > secs * 1000) return res();
      const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      maxTilt = Math.max(maxTilt, (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI);
      const b = w.bump ? w.bump() : null;
      if (b && b.name) bumpNames.push(b.name);
      const rec = w.recovering ? w.recovering() : false;
      if (rec && !wasRec) recovers += 1; wasRec = rec;
      const el = (w.clock ? w.clock() : 0) - c0;
      const dist = target ? Math.hypot(rb.position.x - target.x, rb.position.y - target.y) : null;
      if (dist !== null) minDist = Math.min(minDist, dist);
      if (el - last >= 2) {
        last = el;
        out.push({ t: +el.toFixed(0), x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2),
          d: dist === null ? null : +(dist * 100).toFixed(0), rec: rec ? 1 : 0 });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  return { simSeconds: +((w.clock ? w.clock() : 0) - c0).toFixed(1), maxTilt: +maxTilt.toFixed(1),
    bumps: bumpNames, recovers, minDistCm: +(minDist * 100).toFixed(1), trace: out };
}, seconds);

// 1. table trip from the start
await ask('go to the table');
const a = await trace(32);
console.log('TABLE FROM START:', JSON.stringify({ ...a, trace: undefined }));
for (const p of a.trace) console.log(`  t=${p.t}s pos=(${p.x},${p.y}) dist=${p.d}cm rec=${p.rec}`);
console.log('  bumps:', JSON.stringify(a.bumps.slice(0, 6)));

// 2. put the crate between the robot and the table
const clickN = async (label, n) => {
  for (let i = 0; i < n; i++) await page.locator(`button[aria-label="${label}"]`).click();
  await page.waitForTimeout(300);
};
await clickN('crate east', 14);
await clickN('crate north', 8);
const cratePos = await page.evaluate(() => window.__rbDebug.project ? 'ok' : 'no');
await page.waitForTimeout(1500);
console.log('crate moved, room rebuilt', cratePos);

await ask('go to the table');
const b = await trace(32);
console.log('TABLE WITH CRATE IN THE WAY:', JSON.stringify({ ...b, trace: undefined }));
for (const p of b.trace) console.log(`  t=${p.t}s pos=(${p.x},${p.y}) dist=${p.d}cm rec=${p.rec}`);
console.log('  bumps:', JSON.stringify(b.bumps.slice(0, 8)));
await browser.close();
