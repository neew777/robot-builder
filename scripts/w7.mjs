import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.locator('button', { hasText: 'go to the table' }).first().click({ timeout: 10000 });
const read = async () => {
  const t = ((await page.locator('.field-note').filter({ hasText: 'Body' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const n = ((await page.locator('.field-note').filter({ hasText: 'Target' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  const m = t.match(/([\d.]+) cm\/s/); const p = t.match(/path (\d+) mm/); const d = t.match(/([\d.]+) m from start/); const f=t.match(/(\d+) fps/);
  return { speed: m?+m[1]:0, path: p?+p[1]:0, dist: d?+d[1]:0, fps: f?+f[1]:0, note: n.slice(0,160) };
};
await page.waitForTimeout(2500);
await page.screenshot({ path: '/downloads/w7-live-a.png' });
const a = await read();
let best = 0;
for (let i=0;i<9;i++){ await page.waitForTimeout(1250); const r = await read(); best=Math.max(best,r.speed); if(i%3===2) console.log('sample', JSON.stringify(r)); }
await page.screenshot({ path: '/downloads/w7-live-b.png' });
const b = await read();
console.log('first', JSON.stringify(a)); console.log('last', JSON.stringify(b));
console.log('LIVE measured avg cm/s:', ((b.path-a.path)/1000/ ( (2.5+9*1.25) ) *100).toFixed(1), 'peak', best, 'net', (b.dist-a.dist).toFixed(2), 'm');
await browser.close();
