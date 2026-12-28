import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Brain' }).click();
await page.waitForTimeout(600);
const box = page.locator('input[placeholder="Say something to your robot"]');
await box.waitFor({ timeout: 8000 });
await box.fill('روح للترابيزة');
await page.waitForTimeout(200);
await box.press('Enter');
await page.waitForTimeout(3000);
const out = await page.evaluate(() => {
  const txt = document.body.innerText;
  const idx = txt.indexOf('الترابيزة');
  return { hasArabicReply: /ماشي/.test(txt), arabicLine: idx >= 0 ? txt.slice(Math.max(0, idx - 120), idx + 60) : null,
    robotMoving: !!(window.__rbDebug && window.__rbDebug.world.gaitPhase && window.__rbDebug.world.gaitPhase() > 0) };
});
console.log('RESULT', JSON.stringify(out));
await browser.close();
