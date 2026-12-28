import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
// physics on + walk on
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1500);
await page.locator('label.toggle', { hasText: 'tripod gait' }).locator('input').check();
const setRange = async (name, val) => page.evaluate(([n, v]) => {
  const rows = [...document.querySelectorAll('label.joint-row')];
  const row = rows.find((r) => (r.querySelector('.joint-name')?.textContent || '').trim() === n);
  const input = row.querySelector('input[type=range]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, String(v));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}, [name, val]);
const read = async () => {
  const t = ((await page.locator('.field-note').filter({ hasText: 'Body' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const m = t.match(/([\d.]+) cm\/s/); const f = t.match(/(\d+) fps/); const p = t.match(/path (\d+) mm/);
  return { speed: m ? +m[1] : 0, fps: f ? +f[1] : 0, path: p ? +p[1] : 0 };
};
const combos = [[700,45,30],[400,60,32],[300,75,34],[250,85,36],[500,80,34]];
for (const [cycle, stride, lift] of combos) {
  await setRange('Cycle', cycle); await setRange('Stride', stride); await setRange('Step height', lift);
  await page.waitForTimeout(1200);
  const before = await read();
  let best = 0, samples = [];
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(600); const r = await read(); samples.push(r.speed); best = Math.max(best, r.speed); }
  const after = await read();
  const pathDelta = after.path - before.path;
  console.log(`cycle ${cycle} stride ${stride} lift ${lift}: peak ${best.toFixed(1)} cm/s, median ${samples.sort((a,b)=>a-b)[3].toFixed(1)}, path+${pathDelta} mm in 6s -> ${(pathDelta/6/10).toFixed(1)} cm/s avg, ${after.fps} fps`);
}
await browser.close();
