import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);

const feet = () => {
  const d = window.__rbDebug;
  const entries = [...d.world.bodies.entries()];
  const root = entries.find(([id]) => id === d.project.rootLinkId);
  const out = {};
  if (!root) return out;
  const rb = root[1].body;
  for (const [, lb] of entries) {
    if (!/foot/i.test(lb.link.name || '')) continue;
    out[lb.link.name] = {
      x: +(lb.body.position.x - rb.position.x).toFixed(3),
      y: +(lb.body.position.y - rb.position.y).toFixed(3),
    };
  }
  return out;
};

await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(2500);
const before = await page.evaluate(feet);
console.log('at 0 deg:', JSON.stringify(before));

// drive every hip joint to +10 degrees through its own slider
const setSlider = async (name, value) => page.evaluate(([n, v]) => {
  const input = document.querySelector(`input[aria-label="${n} angle"]`);
  if (!input) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, String(v));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, [name, value]);

const hips = ['hip_front_l', 'hip_mid_l', 'hip_rear_l', 'hip_front_r', 'hip_mid_r', 'hip_rear_r'];
for (const h of hips) await setSlider(h, 10);
await page.waitForTimeout(2500);
const after = await page.evaluate(feet);
console.log('at +10 deg:', JSON.stringify(after));

let dx = 0;
let dy = 0;
let n = 0;
for (const k of Object.keys(before)) {
  if (!after[k]) continue;
  dx += Math.abs(after[k].x - before[k].x);
  dy += Math.abs(after[k].y - before[k].y);
  n += 1;
}
console.log('mean foot shift with hips at +10 deg: x', (dx / n).toFixed(3), 'm, y', (dy / n).toFixed(3), 'm');
await browser.close();
