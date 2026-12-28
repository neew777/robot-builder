import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(4000);
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
await page.waitForTimeout(700);
await page.locator('.tree-joint-link', { hasText: 'hip' }).first().click({ timeout: 8000 });
await page.waitForTimeout(400);
await page.locator('.bottom-nav button', { hasText: 'Edit' }).click();
await page.waitForTimeout(800);
console.log('PASS:', (await page.locator('.load-check').first().innerText()).replace(/\n+/g,' | ').slice(0,200));
await page.screenshot({ path: '/downloads/rb-pass.png' });
// make it fail: set the effort rating to 0.5
const effort = page.locator('.inspector-fields input[type="number"]').filter({ hasNot: page.locator('nothing') });
const inputs = await page.locator('input[type="number"]').all();
let set = false;
for (const el of inputs) {
  const label = await el.evaluate((n) => (n.closest('.field, label')?.textContent ?? '').slice(0, 40));
  if (/effort/i.test(label)) { await el.fill('0.5'); await el.blur(); set = true; break; }
}
console.log('effort set:', set);
await page.waitForTimeout(900);
console.log('FAIL:', (await page.locator('.load-check').first().innerText()).replace(/\n+/g,' | ').slice(0,220));
await page.screenshot({ path: '/downloads/rb-fail.png' });
await browser.close();
