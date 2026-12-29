import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(800);
const els = await page.evaluate(() => [...document.querySelectorAll('button, input, label, [role=switch]')]
  .map((e, i) => ({ i, tag: e.tagName, type: e.type || '', text: (e.textContent || '').trim().slice(0, 40), cls: (e.className || '').toString().slice(0, 30) }))
  .filter((e) => /phys|on|off|run/i.test(e.text) || e.type === 'checkbox'));
console.log('CANDIDATES', JSON.stringify(els.slice(0, 12)));
const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('button, label, [role=switch]')].find((e) => /physics/i.test(e.textContent || ''));
  if (el) { el.click(); return (el.textContent || '').trim().slice(0, 40); }
  const cb = document.querySelector('input[type=checkbox]'); if (cb) { cb.click(); return 'checkbox'; }
  return null;
});
await page.waitForTimeout(3000);
const st = await page.evaluate(() => ({ clicked: true, hasDebug: !!window.__rbDebug,
  worldKeys: window.__rbDebug ? Object.keys(window.__rbDebug) : [],
  notes: [...document.querySelectorAll('p.field-note')].map((e) => e.textContent).slice(0, 4) }));
console.log('CLICKED', JSON.stringify(clicked));
console.log('STATE', JSON.stringify(st));
await browser.close();
