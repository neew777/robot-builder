import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.locator('button', { hasText: 'go to the corner' }).first().click({ timeout: 8000 });
const read = async () => ((await page.locator('.field-note').filter({ hasText: 'Body' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
for (const ms of [3000, 6000, 6000, 6000]) { await page.waitForTimeout(ms); console.log('t+', ms, ':', await read()); }
await page.screenshot({ path: '/downloads/w4-speed.png' });
await browser.close();
