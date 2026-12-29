import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(2500);

const ask = async (text) => {
  const input = page.locator('#world-instruction');
  await input.fill(text);
  await input.press('Enter');
  await page.waitForTimeout(1000);
  const note = await page.evaluate(() => ([...document.querySelectorAll('p.field-note')]
    .map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '');
  console.log(`ASK "${text}" -> ${note.slice(0, 150)}`);
  return note;
};

const trace = async (seconds, everySec) => page.evaluate(async ([secs, every]) => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
  const m = note.match(/Target (-?[\d.]+), (-?[\d.]+)/);
  const target = m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  const c0 = w.clock ? w.clock() : 0;
  const out = [];
  let maxTilt = 0, bumps = 0, recovers = 0, wasRec = false, minDist = Infinity;
  let lastSample = -1;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > secs * 1000) return res();
      const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      const tilt = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
      maxTilt = Math.max(maxTilt, tilt);
      const b = w.bump ? w.bump() : null; if (b) bumps += 1;
      const rec = w.recovering ? w.recovering() : false;
      if (rec && !wasRec) recovers += 1; wasRec = rec;
      const el = (w.clock ? w.clock() : 0) - c0;
      if (target) minDist = Math.min(minDist, Math.hypot(rb.position.x - target.x, rb.position.y - target.y));
      if (el - lastSample >= every) {
        lastSample = el;
        out.push({ t: +el.toFixed(1), x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2),
          tilt: +tilt.toFixed(1), dist: target ? +(Math.hypot(rb.position.x - target.x, rb.position.y - target.y) * 100).toFixed(0) : null });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  const c1 = w.clock ? w.clock() : 0;
  return { target, simSeconds: +(c1 - c0).toFixed(1), maxTilt: +maxTilt.toFixed(1), bumps, recovers,
    minDistCm: +(minDist * 100).toFixed(1), trace: out };
}, [seconds, everySec]);

await ask('go to the table');
const r = await trace(45, 5);
console.log('simSeconds', r.simSeconds, 'maxTilt', r.maxTilt, 'bumps', r.bumps, 'recovers', r.recovers, 'minDistCm', r.minDistCm, 'target', JSON.stringify(r.target));
for (const p of r.trace) console.log(` t=${p.t}s pos=(${p.x},${p.y}) dist=${p.dist}cm tilt=${p.tilt}`);
const finalNote = await page.evaluate(() => ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').join(' | ')));
console.log('FINAL NOTE:', finalNote.slice(0, 300));
const geo = await page.evaluate(() => { const w = window.__rbDebug.world; const d = window.__rbDebug;
  const out = { scale: d.project && d.project.meta ? d.project.meta.robotScale : null, contacts: 0 };
  const feet = [];
  for (const [id, e] of w.bodies.entries()) { const n = (d.project.links.find(l => l.id === id) || {}).name || '';
    if (/foot/i.test(n)) feet.push({ n, x: +e.body.position.x.toFixed(3), y: +e.body.position.y.toFixed(3) });
    if (e.body.mass) out.bodyMass = Math.max(out.bodyMass || 0, e.body.mass); }
  out.feet = feet;
  const xs = feet.map(f => f.x), ys = feet.map(f => f.y);
  if (feet.length) { out.spanX = +((Math.max(...xs) - Math.min(...xs)) * 1000).toFixed(0); out.spanY = +((Math.max(...ys) - Math.min(...ys)) * 1000).toFixed(0); }
  return out; });
console.log('GEO', JSON.stringify(geo));
await browser.close();
