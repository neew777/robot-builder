import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(800);
await page.locator('button', { hasText: 'Watch full screen' }).first().click();
await page.waitForTimeout(1500);
await page.locator('.room-actions .chip', { hasText: 'corner' }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: '/downloads/w31-live-body-a.png' });
console.log('A:', ((await page.locator('.room-note').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 150));
await page.waitForTimeout(4000);
await page.screenshot({ path: '/downloads/w31-live-body-b.png' });
console.log('B:', ((await page.locator('.room-note').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 150));
await browser.close();
