import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
await page.waitForTimeout(22000); // settle: about 9 simulated seconds
const stats = async (ms, label) => page.evaluate(async ([dur, lab]) => {
  const w = window.__rbDebug.world; w.resetLoadStats();
  await new Promise((r) => setTimeout(r, dur));
  const s = w.loadStats();
  return { lab, frames: s.frames, atLimit: s.atLimit, pct: +(s.fraction * 100).toFixed(1), peak: +w.torquePeak().toFixed(2) };
}, [ms, label]);
console.log('STANDING', JSON.stringify(await stats(8000, 'standing')));
await page.locator('#world-instruction').fill('go to the table');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(500);
console.log('WALKING', JSON.stringify(await stats(12000, 'walking')));
await page.locator('#world-instruction').fill('go to the corner');
await page.locator('#world-instruction').press('Enter');
await page.waitForTimeout(500);
console.log('TURNING', JSON.stringify(await stats(14000, 'turning')));
await browser.close();
