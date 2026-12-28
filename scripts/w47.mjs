import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1200);
const setSlider = async (max, value) => {
  await page.evaluate(([m, v]) => {
    const el = [...document.querySelectorAll('input[type=range]')].find((e) => e.max === m);
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [max, value]);
};
await setSlider('60', 5); await setSlider('90', 11);

// which way does the body's local frame point in the world?
const axes = await page.evaluate(() => {
  const d = window.__rbDebug; const w = d.world;
  const rb = [...w.bodies.entries()].find(([id]) => id === d.project.rootLinkId)[1].body;
  const q = rb.quaternion;
  const rot = (v) => { const o = { x: v.x, y: v.y, z: v.z }; q.vmult(o, o); return [+o.x.toFixed(3), +o.y.toFixed(3), +o.z.toFixed(3)]; };
  return { localX: rot({ x: 1, y: 0, z: 0 }), localY: rot({ x: 0, y: 1, z: 0 }), localZ: rot({ x: 0, y: 0, z: 1 }) };
});
console.log('BODY AXES IN WORLD', JSON.stringify(axes));

await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
const pushBox = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');

const run = async (label, pushOn, wallSeconds) => {
  if (pushOn) await pushBox.check(); else await pushBox.uncheck();
  await page.waitForTimeout(1200);
  const res = await page.evaluate(async (seconds) => {
    const d = window.__rbDebug; const w = d.world;
    const entries = [...w.bodies.entries()];
    const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
    const feetBodies = entries.filter(([, lb]) => /foot/i.test(lb.link.name || ''));
    const start = { x: rb.position.x, y: rb.position.y };
    const clear = {}; for (const [, lb] of feetBodies) clear[lb.link.name.replace('foot_', '')] = -Infinity;
    let maxTilt = 0, zMin = Infinity, zMax = -Infinity, badStance = 0, frames = 0, minFoot = Infinity, maxFoot = -Infinity, minDown = 6;
    const t0 = performance.now();
    await new Promise((res) => {
      const tick = () => {
        if (performance.now() - t0 > seconds * 1000) return res();
        const q = rb.quaternion;
        const up = { x: -1, y: 0, z: 0 }; q.vmult(up, up);
        const tilt = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
        if (tilt > maxTilt) maxTilt = tilt;
        const zs = feetBodies.map(([, lb]) => lb.body.position.z);
        const zmin = Math.min(...zs);
        minFoot = Math.min(minFoot, zmin); maxFoot = Math.max(maxFoot, Math.max(...zs));
        const down = zs.filter((z) => z - zmin < 0.02).length;
        if (down < 5) badStance += 1;
        if (down < minDown) minDown = down;
        feetBodies.forEach(([, lb], i) => {
          const k = lb.link.name.replace('foot_', '');
          const c = (zs[i] - zmin) * 1000;
          if (c > clear[k]) clear[k] = c;
        });
        zMin = Math.min(zMin, rb.position.z); zMax = Math.max(zMax, rb.position.z);
        frames += 1;
        requestAnimationFrame(tick);
      };
      tick();
    });
    return { clear: Object.fromEntries(Object.entries(clear).map(([k, v]) => [k, +v.toFixed(1)])),
      maxTilt: +maxTilt.toFixed(2), frames, badStance, minDown,
      bodyZ: [+(zMin * 1000).toFixed(1), +(zMax * 1000).toFixed(1)],
      dx: +((rb.position.x - start.x) * 1000).toFixed(0), dy: +((rb.position.y - start.y) * 1000).toFixed(0),
      minFoot: +(minFoot * 1000).toFixed(1), maxFoot: +(maxFoot * 1000).toFixed(1) };
  }, wallSeconds);
  console.log(`--- ${label} (push ${pushOn ? 'on' : 'off'}) frames ${res.frames}`);
  console.log('CLEARANCE_mm', JSON.stringify(res.clear));
  console.log('maxTilt', res.maxTilt, 'framesUnder5Feet', res.badStance, '/', res.frames, 'minFeetDown', res.minDown, 'bodyZ', JSON.stringify(res.bodyZ), 'dx', res.dx, 'dy', res.dy, 'footZ', res.minFoot, '-', res.maxFoot);
  await page.screenshot({ path: `/downloads/w47-${pushOn ? 'push' : 'inplace'}.png` });
  return res;
};
const a = await run('step in place', false, 20);
const b = await run('push on', true, 20);
console.log('SUMMARY', JSON.stringify({ a, b }));
await browser.close();
