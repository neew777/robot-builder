import { chromium } from 'playwright-core';
const base = process.env.URL || 'http://localhost:4192/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(base + '?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
await page.waitForTimeout(600);
await page.locator('.tree-row', { hasText: 'body' }).first().locator('.tree-main').click();
await page.waitForTimeout(300);
await page.locator('.bottom-nav button', { hasText: 'Edit' }).click();
await page.waitForTimeout(500);
// scroll to geometry block
await page.locator('text=Body from a description').scrollIntoViewIfNeeded().catch(()=>{});
await page.waitForTimeout(300);
await page.screenshot({ path: '/downloads/d7-01-profile-ui.png' });
// build a profile
await page.locator('.chip', { hasText: 'Bracket' }).first().click();
await page.waitForTimeout(200);
await page.locator('button', { hasText: /Build bracket/ }).first().click();
await page.waitForTimeout(900);
console.log('profile note:', await page.locator('.field-note').filter({ hasText: 'Profiled' }).first().textContent().catch(()=>null));
await page.screenshot({ path: '/downloads/d7-02-profile.png' });
// back to primitive, then generate a body
await page.locator('button', { hasText: 'Back to primitive' }).first().click();
await page.waitForTimeout(400);
await page.locator('input[placeholder*="beetle"]').fill('long low armoured beetle about 300 mm');
await page.locator('button', { hasText: 'Generate hull' }).first().click();
await page.waitForTimeout(900);
console.log('generated:', await page.locator('.field-note').filter({ hasText: 'heard' }).first().textContent().catch(()=>null));
await page.screenshot({ path: '/downloads/d7-03-generated.png' });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 25000 }),
  page.locator('.topbar-actions button', { hasText: 'Export' }).click(),
]);
await dl.saveAs('/downloads/d7-build.zip');
console.log('errors', JSON.stringify(errs.slice(0,3)));
await browser.close();
