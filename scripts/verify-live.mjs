// End-to-end proof on the live site: sign in, save a project, then load it from a
// second browser context that shares no storage (a second device).
import { chromium } from 'playwright-core';

const URL = 'https://neew777.github.io/robot-builder/';
const EMAIL = 'robot-test@example.com';
const PASSWORD = 'Rb-Test-7Kq2mV9x';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});

async function device(label) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  return { context, page, errors, label };
}

async function signIn(d) {
  await d.page.locator('.topbar-actions button', { hasText: 'Projects' }).click();
  await d.page.waitForTimeout(600);
  const email = d.page.locator('.auth-form input[type=email]');
  if (await email.count()) {
    await email.fill(EMAIL);
    await d.page.locator('.auth-form input[type=password]').fill(PASSWORD);
    await d.page.locator('.auth-form button', { hasText: 'Sign in' }).click();
    await d.page.waitForTimeout(3500);
  }
  const signed = await d.page.locator('.auth-row').innerText().catch(() => 'not signed in');
  return signed;
}

// --- device 1: sign in and save ---
const a = await device('A');
const signedA = await signIn(a);
await a.page.locator('.modal-actions button', { hasText: 'Save current robot' }).click();
await a.page.waitForTimeout(3500);
const listA = await a.page.locator('.project-list li').allInnerTexts().catch(() => []);
await a.page.screenshot({ path: '/downloads/rb-live-signedin.png' });

// --- device 2: fresh storage, sign in, expect the project to be there ---
const b = await device('B');
const signedB = await signIn(b);
const listB = await b.page.locator('.project-list li').allInnerTexts().catch(() => []);
let opened = '';
if (await b.page.locator('.project-open').count()) {
  await b.page.locator('.project-open').first().click();
  await b.page.waitForTimeout(3000);
  opened = await b.page.locator('.project-name').first().inputValue().catch(() => '');
}
await b.page.screenshot({ path: '/downloads/rb-live-reloaded.png' });
const canvasB = await b.page.locator('canvas').count();

console.log(JSON.stringify({
  signedA, signedB,
  listA, listB,
  openedProjectName: opened,
  canvasOnDevice2: canvasB,
  errorsA: a.errors.slice(0, 4),
  errorsB: b.errors.slice(0, 4),
}, null, 2));

await browser.close();
