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
const LIFT = Number(process.argv[2] || 20);
await setSlider('60', LIFT); await setSlider('90', 11);
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
const pushBox = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');
if (await pushBox.isChecked()) await pushBox.uncheck();
await page.waitForTimeout(1200);
const res = await page.evaluate(async () => {
  const d = window.__rbDebug; const w = d.world;
  const entries = [...w.bodies.entries()];
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || ''));
  const maxFoot = {}; for (const [, lb] of feet) maxFoot[lb.link.name.replace('foot_', '')] = -Infinity;
  let maxHip = 0, maxHipTgt = 0, bodyZmin = Infinity, bodyZmax = -Infinity;
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 12000) return res();
      for (const [, lb] of feet) {
        const k = lb.link.name.replace('foot_', '');
        maxFoot[k] = Math.max(maxFoot[k], lb.body.position.z * 1000);
      }
      const tr = w.trace ? w.trace() : [];
      for (const r of tr) if (r.joint === 1) { maxHip = Math.max(maxHip, Math.abs(r.cur)); maxHipTgt = Math.max(maxHipTgt, Math.abs(r.tgt)); }
      bodyZmin = Math.min(bodyZmin, rb.position.z); bodyZmax = Math.max(bodyZmax, rb.position.z);
      requestAnimationFrame(tick);
    };
    tick();
  });
  return { maxFoot: Object.fromEntries(Object.entries(maxFoot).map(([k, v]) => [k, +v.toFixed(1)])),
    maxHip: +maxHip.toFixed(2), maxHipTgt: +maxHipTgt.toFixed(2),
    bodyZ: [+(bodyZmin * 1000).toFixed(1), +(bodyZmax * 1000).toFixed(1)] };
});
console.log(`LIFT ${LIFT} deg -> max foot z mm`, JSON.stringify(res.maxFoot));
console.log('max |hip angle|', res.maxHip, 'max |hip target|', res.maxHipTgt, 'bodyZ', JSON.stringify(res.bodyZ));
await browser.close();
