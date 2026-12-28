import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);

// put a box between the robot and the corner
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(800);
await page.locator('.room-editor button', { hasText: 'add box' }).click();
await page.waitForTimeout(400);

// ask for the corner in words
await page.locator('.bottom-nav button', { hasText: 'Brain' }).click();
await page.waitForTimeout(800);
const box = page.locator('.brain-compose:visible input').first();
await box.fill('go to the corner');
await page.locator('.brain-compose:visible button').first().click();
await page.waitForTimeout(1500);
console.log('REPLY:', (await page.locator('.brain-thread:visible').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-200));

await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await page.locator('button', { hasText: 'Watch full screen' }).first().click();
await page.waitForTimeout(1200);
for (let i = 0; i < 5; i++) {
  await page.waitForTimeout(1200);
  const note = ((await page.locator('.room-note').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
  console.log('NOTE t+' + i, note.slice(0, 200));
}
await page.screenshot({ path: '/downloads/w25-live-route.png' });
await browser.close();
