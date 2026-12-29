import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(4000);
const d = await page.evaluate(() => {
  const d = window.__rbDebug || {};
  const w = d.world;
  return { debugKeys: Object.keys(d), hasWorld: !!w,
    worldKeys: w ? Object.keys(w) : [],
    projectKeys: d.project ? Object.keys(d.project) : [],
    rootId: d.project ? d.project.rootLinkId : null,
    bodies: w && w.bodies ? w.bodies.size : null,
    firstBodyKeys: w && w.bodies ? Object.keys([...w.bodies.values()][0] || {}) : [],
    sampleIds: w && w.bodies ? [...w.bodies.keys()].slice(0,4) : [],
    linkNames: d.project && d.project.links ? d.project.links.slice(0,4).map(l=>l.name) : [] };
});
console.log('DIAG', JSON.stringify(d));
await browser.close();
