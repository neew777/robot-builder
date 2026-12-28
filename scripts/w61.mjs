import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
const note = () => page.evaluate(() => {
  const t = [...document.querySelectorAll('p.field-note')].map((e) => e.textContent || '')
    .find((x) => /Target |did not catch|مش فاهم/.test(x));
  return t || '(no target note)';
});
const ask = async (text) => {
  const input = page.locator('#world-instruction');
  await input.fill(text);
  await input.press('Enter');
  await page.waitForTimeout(900);
  console.log(`ASK "${text}"\n   -> ${(await note()).slice(0, 130)}`);
};
await ask('go to the table');
await ask('روح للترابيزة');
await ask('go to the crate');
await ask('make me a sandwich');
await ask('روح فين؟');
await ask('go to the corner');
await browser.close();
