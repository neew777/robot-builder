// Screenshot the built app at phone and desktop sizes with the system Chrome,
// and walk the phone UI: tree sheet, select a link, edit sheet.
import { chromium } from 'playwright-core';

const url = process.env.URL || 'http://localhost:4173/';
const out = process.env.OUT || '/downloads';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});

const errors = [];
async function newPage(width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile,
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404')) errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  return { page, context };
}

{
  const { page, context } = await newPage(390, 844, true);
  await page.screenshot({ path: `${out}/rb-phone.png` });

  await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/rb-phone-tree.png` });

  const rows = page.locator('.tree-main');
  const count = await rows.count();
  await rows.nth(Math.min(8, count - 1)).click();
  await page.waitForTimeout(400);
  await page.locator('.sheet-tabs button', { hasText: 'Edit' }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/rb-phone-edit.png` });

  await page.locator('.sheet-tabs button', { hasText: 'Parts' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/rb-phone-parts.png` });
  await page.locator('.library-item', { hasText: 'Body panel' }).click();
  await page.waitForTimeout(600);
  await page.locator('.sheet-head .icon-button').click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/rb-phone-added.png` });
  console.log('tree rows:', count);
  await context.close();
}

{
  const { page, context } = await newPage(1280, 800, false);
  await page.screenshot({ path: `${out}/rb-desktop.png` });
  await page.locator('.panel-tabs button', { hasText: 'Tree' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/rb-desktop-tree.png` });
  await context.close();
}

await browser.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
