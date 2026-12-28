import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const cap of [6, 1.5]) {
  const page = await ctx.newPage();
  await page.addInitScript((c) => { window.__rbYaw = c; }, cap);
  await page.goto('http://localhost:4207/index.html?v=' + Date.now() + cap, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
  await page.waitForTimeout(400);
  await page.locator('button', { hasText: 'Watch full screen' }).first().click();
  await page.waitForTimeout(1000);
  await page.locator('.room-actions .chip', { hasText: 'corner' }).click();
  const note = async () => ((await page.locator('.room-note').first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(1200); console.log('yawcap ' + cap + ' t+' + (i+1), (await note()).slice(0, 60)); }
  await page.screenshot({ path: `/downloads/w17-yaw${cap}.png` });
  await page.close();
}
await browser.close();
