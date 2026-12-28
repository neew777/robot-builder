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
await page.waitForTimeout(1200);
console.log('compose count', await page.locator('.brain-compose').count());
console.log('input count', await page.locator('.brain-compose input').count());
console.log('button count', await page.locator('.brain-compose button').count());
const box = page.locator('.brain-compose input').first();
await box.fill('روح للترابيزة');
await page.waitForTimeout(500);
const btn = page.locator('.brain-compose button').first();
console.log('disabled?', await btn.isDisabled());
console.log('value', await box.inputValue());
await page.screenshot({ path: '/downloads/w23-brain.png' });
await browser.close();
