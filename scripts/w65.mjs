import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(300);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(900);
const out = await page.evaluate(() => {
  const d = window.__rbDebug; const p = d.project;
  const legs = ['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'];
  const feet = legs.map((leg) => p.links.find((l) => l.name === `foot_${leg}`));
  const hips = legs.map((leg) => p.joints.find((j) => j.name === `hip_${leg}`));
  const knees = legs.map((leg) => p.joints.find((j) => j.name === `knee_${leg}`));
  const m0 = d.computeWorld(p, {});
  const f0 = feet.map((f) => m0.get(f.id).position);
  const spanY = Math.max(...f0.map((f) => f.y)) - Math.min(...f0.map((f) => f.y));
  const spanX = Math.max(...f0.map((f) => f.x)) - Math.min(...f0.map((f) => f.x));
  const root = m0.get(p.rootLinkId).position;
  const mass = p.links.reduce((a, l) => a + l.mass, 0);
  // lift per degree at zero pose, splayed
  const a1 = {}; hips.forEach((h, i) => { a1[h.id] = (legs[i].endsWith('_l') ? 1 : -1) * 1; });
  const m1 = d.computeWorld(p, a1);
  const z0 = f0.reduce((a, f) => a + f.z, 0) / 6;
  const z1 = feet.map((f) => m1.get(f.id).position.z).reduce((a, z) => a + z, 0) / 6;
  // stride per degree from the knee
  const a2 = {}; knees.forEach((k) => { a2[k.id] = 1; });
  const m2 = d.computeWorld(p, a2);
  const x0 = f0.reduce((a, f) => a + f.x, 0) / 6;
  const x2 = feet.map((f) => m2.get(f.id).position.x).reduce((a, z) => a + z, 0) / 6;
  return { links: p.links.length, joints: p.joints.length, mass: +mass.toFixed(3),
    stanceWidthMm: +(spanY * 1000).toFixed(0), stanceDepthMm: +(spanX * 1000).toFixed(0),
    bodyZmm: +(root.z * 1000).toFixed(0), footZmm: +(z0 * 1000).toFixed(0),
    liftPerDegMm: +((z1 - z0) * 1000).toFixed(2), stridePerDegMm: +((x2 - x0) * 1000).toFixed(2),
    bodySizeMm: p.links.find((l) => l.name === 'body')?.size };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
