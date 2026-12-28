import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const gain of [160, 0]) {
  const page = await ctx.newPage();
  await page.addInitScript((g) => { window.__rbServo = g; }, gain);
  await page.goto('http://localhost:4207/index.html?v=' + Date.now() + gain, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
  await page.waitForTimeout(400);
  await page.locator('button', { hasText: 'Watch full screen' }).first().click();
  await page.waitForTimeout(1200);
  await page.locator('.room-actions .chip', { hasText: 'corner' }).click();
  await page.waitForTimeout(7000);
  await page.screenshot({ path: `/downloads/w14-gain${gain}.png` });
  const note = ((await page.locator('.room-note').first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
  console.log(`gain ${gain}:`, note);
  await page.close();
}
await browser.close();
