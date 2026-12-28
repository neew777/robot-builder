import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1200);
const out = await page.evaluate(() => {
  const d = window.__rbDebug; const w = d.world;
  const legs = ['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'];
  const rows = [];
  for (const leg of legs) {
    for (const j of ['hip', 'knee', 'ankle']) {
      const id = d.project.joints.find((x) => x.name === `${j}_${leg}`)?.id;
      const foot = d.project.links.find((l) => l.name === `foot_${leg}`)?.id;
      if (!id || !foot) continue;
      const a = d.computeWorld(d.project, { [id]: 5 }).get(foot)?.position;
      const b = d.computeWorld(d.project, { [id]: -5 }).get(foot)?.position;
      rows.push({ leg, joint: j,
        d: [Math.round((a.x - b.x) * 1e5) / 100, Math.round((a.y - b.y) * 1e5) / 100, Math.round((a.z - b.z) * 1e5) / 100],
        perDeg: [Math.round((a.z - b.z) * 1e4) / 100] });
    }
  }
  // world axis of every actuated joint
  const axes = w.joints.filter((jl) => jl.actuated).map((jl) => {
    const v = { x: jl.axisA.x, y: jl.axisA.y, z: jl.axisA.z };
    jl.parent.quaternion.vmult(v, v);
    return { name: jl.joint.name, axis: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)] };
  });
  return { rows, axes: axes.slice(0, 9) };
});
console.log('kinematic foot travel per +-5 deg (mm) and mm per degree in z');
for (const r of out.rows) console.log(` ${r.leg.padEnd(8)} ${r.joint.padEnd(6)} d=${JSON.stringify(r.d)} zPerDeg=${r.perDeg[0]}`);
console.log('WORLD AXES');
for (const a of out.axes) console.log(' ', a.name.padEnd(16), JSON.stringify(a.axis));
await browser.close();
