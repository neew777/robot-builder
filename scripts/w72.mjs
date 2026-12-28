import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(4000);
const geo = await page.evaluate(() => {
  const d = window.__rbDebug, w = d.world;
  const feet = [];
  let mass = 0, rootY = 0;
  for (const [id, e] of w.bodies.entries()) {
    const n = (d.project.links.find((l) => l.id === id) || {}).name || '';
    if (/foot/i.test(n)) feet.push({ n, x: e.body.position.x, y: e.body.position.y, z: e.body.position.z });
    if (e.body.mass) mass += e.body.mass;
    if (id === d.project.rootLinkId) rootY = e.body.position.y;
  }
  const xs = feet.map((f) => f.x), ys = feet.map((f) => f.y), zs = feet.map((f) => f.z);
  return { count: feet.length, mass: +mass.toFixed(2),
    spanXmm: +((Math.max(...xs) - Math.min(...xs)) * 1000).toFixed(0),
    spanYmm: +((Math.max(...ys) - Math.min(...ys)) * 1000).toFixed(0),
    bodyHeightMm: +((rootY - Math.min(...zs)) * 1000).toFixed(0),
    feet: feet.map((f) => ({ n: f.n, x: +f.x.toFixed(2), y: +f.y.toFixed(2) })) };
});
console.log('GEO-REST', JSON.stringify(geo));
await browser.close();
