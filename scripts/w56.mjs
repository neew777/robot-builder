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
  await page.waitForTimeout(1200);
  const note = await page.evaluate(() => {
    const p = [...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '')
      .find((t) => /Target /.test(t));
    return p || '';
  });
  console.log(`ASK "${text}" -> ${note}`);
  return note;
};

const watch = async (seconds) => page.evaluate(async (secs) => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const note = ([...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '').find((t) => /Target /.test(t))) || '';
  const m = note.match(/Target (-?[\d.]+), (-?[\d.]+)/);
  const target = m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  const start = { x: rb.position.x, y: rb.position.y };
  const c0 = w.clock ? w.clock() : 0;
  let minDist = Infinity, maxTilt = 0, falls = 0, bumps = 0, recovers = 0, wasRecovering = false;
  let arrivedAt = null;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > secs * 1000) return res();
      const q = rb.quaternion; const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
      const tilt = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
      maxTilt = Math.max(maxTilt, tilt);
      if (tilt > 45) falls += 1;
      const b = w.bump ? w.bump() : null; if (b) bumps += 1;
      const rec = w.recovering ? w.recovering() : false;
      if (rec && !wasRecovering) recovers += 1;
      wasRecovering = rec;
      if (target) {
        const dist = Math.hypot(rb.position.x - target.x, rb.position.y - target.y);
        minDist = Math.min(minDist, dist);
        if (arrivedAt === null && dist < 0.2) arrivedAt = (w.clock ? w.clock() : 0) - c0;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  const c1 = w.clock ? w.clock() : 0;
  return { target, start: { x: +start.x.toFixed(2), y: +start.y.toFixed(2) },
    end: { x: +rb.position.x.toFixed(2), y: +rb.position.y.toFixed(2) },
    minDistCm: +(minDist * 100).toFixed(1), arrivedAfter: arrivedAt === null ? null : +arrivedAt.toFixed(1),
    simSeconds: +(c1 - c0).toFixed(1), maxTilt: +maxTilt.toFixed(1), falls, bumps, recovers };
}, seconds);

const phase = process.argv[2] || 'a';
if (phase === 'a') {
  await ask('go to the corner');
  console.log('CORNER TRIP', JSON.stringify(await watch(40)));
  await ask('go to the table');
  console.log('TABLE TRIP', JSON.stringify(await watch(45)));
} else if (phase === 'b') {
  await ask('go to the corner');
  console.log('CORNER TRIP', JSON.stringify(await watch(40)));
  await ask('روح للترابيزة');
  console.log('ARABIC TRIP', JSON.stringify(await watch(25)));
}
await browser.close();
