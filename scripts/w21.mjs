import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const src = readFileSync('/workspace/robot-builder/scripts/w20.mjs', 'utf8');
const body = src.slice(src.indexOf('const measure = () => {'), src.indexOf('const browser = await'));
const measure = new Function(body + '; return measure;')();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const crouch of [-0.5, -0.9, -1.4]) {
  const page = await ctx.newPage();
  await page.addInitScript((c) => { window.__rbCrouch = c; }, crouch);
  await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now() + crouch, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
  await page.waitForTimeout(300);
  await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
  await page.waitForTimeout(2500);
  const stand = await page.evaluate(measure);
  await page.locator('label.toggle', { hasText: 'tripod gait' }).locator('input').check();
  let worst = Infinity;
  for (let i = 0; i < 10; i++) { await page.waitForTimeout(600); const m = await page.evaluate(measure); worst = Math.min(worst, m.margin); }
  console.log('crouch ' + crouch + ': standing bodyZ ' + stand.bodyZ + ' comZ ' + stand.com.z + ' margin ' + stand.margin + ' | walking worst margin ' + worst.toFixed(4));
  await page.close();
}
await browser.close();
