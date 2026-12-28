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
await page.waitForTimeout(800);
const out = await page.evaluate(() => {
  const d = window.__rbDebug;
  const legs = ['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'];
  const footOf = (leg) => d.project.links.find((l) => l.name === `foot_${leg}`)?.id;
  const hips = legs.map((leg) => ({ leg, id: d.project.joints.find((j) => j.name === `hip_${leg}`)?.id, foot: footOf(leg) }));
  const rows = [];
  for (const sign of [-1, 1]) {
    for (const deg of [0, 5, 10, 15, 20, 30, 40, 49]) {
      const angles = {};
      // mirror the sides: sign +1 splays the feet outwards, -1 tucks them in
      for (const h of hips) angles[h.id] = (h.leg.endsWith('_l') ? 1 : -1) * sign * deg;
      const m = d.computeWorld(d.project, angles);
      const feet = hips.map((h) => m.get(h.foot).position);
      const spanY = Math.max(...feet.map((f) => f.y)) - Math.min(...feet.map((f) => f.y));
      const spanX = Math.max(...feet.map((f) => f.x)) - Math.min(...feet.map((f) => f.x));
      // lift per degree just above this angle
      const angles2 = {};
      for (const h of hips) angles2[h.id] = (h.leg.endsWith('_l') ? 1 : -1) * sign * (deg + 1);
      const m2 = d.computeWorld(d.project, angles2);
      const z0 = feet.reduce((a, f) => a + f.z, 0) / 6;
      const z1 = hips.map((h) => m2.get(h.foot).position.z).reduce((a, z) => a + z, 0) / 6;
      rows.push({ sign, deg, spanY: +(spanY * 1000).toFixed(0), spanX: +(spanX * 1000).toFixed(0),
        meanZ: +(z0 * 1000).toFixed(0), zPerDeg: +((z1 - z0) * 1000).toFixed(2) });
    }
  }
  return rows;
});
console.log('mirrored sides: sign +1 splays outwards (the lift direction), -1 tucks in');
for (const r of out) console.log(` ${r.sign > 0 ? 'splayed' : 'tucked '} hip ${String(r.deg).padStart(2)} deg: stance width ${r.spanY} mm, fore-aft span ${r.spanX} mm, mean foot z ${r.meanZ} mm, ${r.zPerDeg} mm/deg`);
await browser.close();
