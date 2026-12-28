import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
const note = async () => ((await page.locator('.field-note').filter({ hasText: 'Body' }).first().textContent().catch(()=>'')) || '').replace(/\s+/g,' ');
for (let i = 0; i < 5; i++) { await page.waitForTimeout(1000); console.log('stand t+' + (i+1) + 's', await note()); }
await page.screenshot({ path: '/downloads/w16-stand.png' });
await page.locator('label.toggle', { hasText: 'tripod gait' }).locator('input').check();
for (let i = 0; i < 5; i++) { await page.waitForTimeout(1000); console.log('walk t+' + (i+1) + 's', await note()); }
await page.screenshot({ path: '/downloads/w16-walk.png' });
await browser.close();
