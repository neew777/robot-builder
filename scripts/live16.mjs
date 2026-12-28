import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('https://neew777.github.io/robot-builder/?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(3500);
await page.locator('.bottom-nav button', { hasText: 'Brain' }).click();
await page.waitForTimeout(500);
await page.locator('.brain-compose input').first().fill('raise the front left knee 10 degrees');
await page.locator('.brain-compose button').first().click();
await page.waitForTimeout(14000);
console.log('BRAIN:', (await page.locator('.brain-turn.robot').last().textContent().catch(()=>'none')).slice(0,150));
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
await page.waitForTimeout(600);
await page.locator('.tree-joint-link', { hasText: 'hip' }).first().click({ timeout: 8000 });
await page.waitForTimeout(300);
await page.locator('.bottom-nav button', { hasText: 'Edit' }).click();
await page.waitForTimeout(700);
await page.locator('.load-check').first().scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
console.log('PASS:', (await page.locator('.load-check').first().innerText()).replace(/\n+/g,' | ').slice(0,120));
await page.screenshot({ path: '/downloads/rb-pass.png' });
const inputs = await page.locator('input[type="text"]').all();
for (const el of inputs) {
  const t = await el.evaluate((n) => (n.closest('label')?.textContent ?? n.parentElement?.parentElement?.textContent ?? ''));
  if (t.trim().startsWith('Effort')) { await el.fill('1'); await el.press('Enter'); break; }
}
await page.waitForTimeout(900);
await page.locator('.load-check').first().scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
console.log('FAIL:', (await page.locator('.load-check').first().innerText()).replace(/\n+/g,' | ').slice(0,120));
await page.screenshot({ path: '/downloads/rb-fail.png' });
await browser.close();
