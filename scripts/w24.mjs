import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);

await page.locator('.bottom-nav button', { hasText: 'Brain' }).click();
await page.waitForTimeout(1000);
const box = page.locator('.brain-compose:visible input').first();
const sendBtn = page.locator('.brain-compose:visible button').first();
await box.fill('روح للترابيزة');
await sendBtn.click();
await page.waitForTimeout(2500);
const t1 = await page.locator('.brain-thread:visible').first().innerText().catch(() => '');
console.log('LIVE-AR:', t1.replace(/\s+/g, ' ').slice(-260));
await page.screenshot({ path: '/downloads/w24-live-brain.png' });

await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(900);
await page.locator('button', { hasText: 'Watch full screen' }).first().click();
await page.waitForTimeout(1500);
const note = await page.locator('.room-note').first().textContent().catch(() => '');
console.log('LIVE-ROOM-NOTE:', (note || '').replace(/\s+/g, ' ').slice(0, 240));
await page.waitForTimeout(4000);
await page.screenshot({ path: '/downloads/w24-live-room.png' });
console.log('LIVE-ROOM-NOTE2:', ((await page.locator('.room-note').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 240));
await browser.close();
