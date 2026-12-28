import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);

await page.locator('.bottom-nav button', { hasText: 'Brain' }).click();
await page.waitForTimeout(1000);
const box = page.locator('.brain-compose:visible input').first();
const sendBtn = page.locator('.brain-compose:visible button').first();

await box.fill('روح للترابيزة');
await sendBtn.click();
await page.waitForTimeout(3000);
const t1 = await page.locator('.brain-thread:visible').first().innerText().catch(() => '');
console.log('THREAD-AR:', t1.replace(/\s+/g, ' ').slice(-400));
await page.screenshot({ path: '/downloads/w22-brain-ar.png' });

await box.fill('go to the crate');
await sendBtn.click();
await page.waitForTimeout(2500);
const t2 = await page.locator('.brain-thread:visible').first().innerText().catch(() => '');
console.log('THREAD-EN:', t2.replace(/\s+/g, ' ').slice(-300));

await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(1000);
const note = await page.locator('.field-note').filter({ hasText: 'Target' }).first().textContent().catch(() => '');
console.log('POSE-NOTE:', (note || '').replace(/\s+/g, ' ').slice(0, 220));
await page.screenshot({ path: '/downloads/w22-pose.png' });
await browser.close();
