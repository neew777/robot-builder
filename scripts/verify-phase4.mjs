import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4191/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text()); });
await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const shot = (n) => page.screenshot({ path: `/downloads/p4-${n}.png` });

await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(600);
await shot('panel');
await page.locator('.toggle input').first().check();
await page.waitForTimeout(300);
const readStatus = async () => (await page.locator('.field-note').first().innerText()).trim();
const settle = [];
for (let i = 0; i < 6; i++) { await page.waitForTimeout(700); settle.push(await readStatus()); }
await shot('standing');
await page.locator('.toggle input').nth(1).check();
const walk = [];
for (let i = 0; i < 8; i++) { await page.waitForTimeout(700); walk.push(await readStatus()); if (i === 2) await shot('walking-a'); if (i === 5) await shot('walking-b'); }
await page.waitForTimeout(400);
await shot('walking-c');
console.log(JSON.stringify({ settle, walk, errors: errs.slice(0, 5) }, null, 1));
await browser.close();
