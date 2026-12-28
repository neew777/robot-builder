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
await page.waitForTimeout(1000);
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
await page.waitForTimeout(1500);
const rows = await page.evaluate(async () => {
  const out = [];
  const t0 = performance.now();
  await new Promise((res) => {
    const tick = () => {
      if (performance.now() - t0 > 4000) return res();
      const d = window.__rbDebug; const w = d.world;
      const dbg = w.debug();
      const entries = [...w.bodies.entries()];
      const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
      const feet = {};
      for (const [, lb] of entries) if (/foot/i.test(lb.link.name || '')) feet[lb.link.name.replace('foot_', '')] = +(lb.body.position.z * 1000).toFixed(1);
      const hips = {}, knees = {};
      for (const j of dbg.joints) {
        const mh = j.name.match(/^hip_(.+)$/);
        if (mh) hips[mh[1]] = { a: +j.angle.toFixed(2), t: +(j.target * 57.3).toFixed(2) };
        const mk = j.name.match(/^knee_(.+)$/);
        if (mk) knees[mk[1]] = { a: +j.angle.toFixed(2), t: +(j.target * 57.3).toFixed(2) };
      }
      out.push({ z: +(rb.position.z * 1000).toFixed(1), feet, hips, knees, phase: +(w.gaitPhase() || 0).toFixed(2) });
      setTimeout(tick, 30);
    };
    tick();
  });
  return out;
});
console.log('samples', rows.length);
const swung = rows.filter((r) => Object.values(r.hips).some((h) => Math.abs(h.t) > 3));
console.log('samples with a hip target over 3 deg:', swung.length);
for (const r of swung.slice(0, 12)) {
  const who = Object.entries(r.hips).filter(([, h]) => Math.abs(h.t) > 3).map(([k, h]) => `${k} ${h.a}/${h.t}`).join(' ');
  console.log(`ph ${r.phase} bodyZ ${r.z} ${who} feet ${JSON.stringify(r.feet)}`);
}
const flat = (arr) => arr.flat();
const maxHipT = Math.max(...flat(rows.map((r) => Object.values(r.hips).map((h) => Math.abs(h.t)))));
const maxHipA = Math.max(...flat(rows.map((r) => Object.values(r.hips).map((h) => Math.abs(h.a)))));
const maxKneeT = Math.max(...flat(rows.map((r) => Object.values(r.knees).map((k) => Math.abs(k.t)))));
const feetAll = flat(rows.map((r) => Object.values(r.feet)));
console.log('max |hip target|', maxHipT.toFixed(2), 'max |hip angle|', maxHipA.toFixed(2), 'max |knee target|', maxKneeT.toFixed(2));
console.log('foot z range mm', Math.min(...feetAll), Math.max(...feetAll), 'bodyZ range', Math.min(...rows.map((r) => r.z)), Math.max(...rows.map((r) => r.z)));
await browser.close();
