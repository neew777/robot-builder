import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text().slice(0, 200)));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + String(e).slice(0, 300)));
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
const before = await page.evaluate(() => ({ text: document.body.innerText.slice(0, 300), buttons: [...document.querySelectorAll('.bottom-nav button')].map((b) => b.textContent) }));
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(3000);
const after = await page.evaluate(() => ({ hasDebug: !!window.__rbDebug, text: document.body.innerText.slice(0, 400),
  notes: [...document.querySelectorAll('p.field-note')].map((e) => e.textContent).slice(0, 6),
  canvas: !!document.querySelector('canvas') }));
console.log('BEFORE', JSON.stringify(before));
console.log('AFTER', JSON.stringify(after));
console.log('LOGS', JSON.stringify(logs.slice(0, 8)));
await browser.close();
