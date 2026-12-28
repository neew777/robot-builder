import { chromium } from 'playwright-core';
const URLBASE = process.env.URL || 'http://localhost:4191/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(URLBASE + '?v=' + Date.now(), { waitUntil: 'load' });
await page.waitForTimeout(3000);
await page.screenshot({ path: '/downloads/d6-01-start.png' });

// select a leg part from the tree
await page.locator('.bottom-nav button', { hasText: 'Tree' }).click();
await page.waitForTimeout(500);
const items = page.locator('.tree-row, .tree button, .part-row');
console.log('tree rows', await items.count());
await page.screenshot({ path: '/downloads/d6-02-tree.png' });
