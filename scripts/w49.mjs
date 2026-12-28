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
await page.locator('label.toggle', { hasText: 'Walk: wave gait' }).locator('input').check();
const pushBox = page.locator('label.toggle', { hasText: 'Push the body forward' }).locator('input');
if (await pushBox.isChecked()) await pushBox.uncheck();
await page.waitForTimeout(1000);
const rows = await page.evaluate(async () => {
  const seen = new Map();
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 8000) return res();
      const tr = window.__rbDebug.world.trace ? window.__rbDebug.world.trace() : [];
      for (const r of tr) seen.set(`${r.joint}:${r.t}`, r);
      setTimeout(tick, 60);
    };
    tick();
  });
  return [...seen.values()].sort((a, b) => a.t - b.t);
});
const hip = rows.filter((r) => r.joint === 1);
const swing = hip.filter((r) => Math.abs(r.tgt) > 1);
console.log('hip samples', hip.length, 'with target over 1 deg', swing.length);
const show = swing.length ? swing.slice(-16) : hip.slice(-10);
for (const r of show) console.log(`t=${r.t} tgt=${r.tgt} cur=${r.cur} tq=${r.tq} g=${r.g} fz=${r.fz}`);
await browser.close();
