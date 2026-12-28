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
await page.waitForTimeout(8000);
const out = await page.evaluate(() => {
  const d = window.__rbDebug; const w = d.world;
  const dbg = w.debug();
  const entries = [...w.bodies.entries()];
  const rb = entries.find(([id]) => id === d.project.rootLinkId)[1].body;
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || '')).map(([, lb]) => [lb.link.name, +(lb.body.position.z*1000).toFixed(1)]);
  const zs = entries.map(([, lb]) => +(lb.body.position.z*1000).toFixed(1));
  return {
    bodyZ: +(rb.position.z*1000).toFixed(1),
    feet, lowestBody: Math.min(...zs),
    joints: w.joints.map((jl, i) => ({ name: dbg.joints[i].name, ang: +dbg.joints[i].angle.toFixed(1),
      tgt: +(dbg.joints[i].target*57.3).toFixed(1), kp: +jl.kp.toFixed(3), kd: +jl.kd.toFixed(3),
      maxT: jl.maxTorque, integ: +jl.integral.toFixed(4) })),
  };
});
console.log('bodyZ mm', out.bodyZ, 'lowest body z mm', out.lowestBody);
console.log('feet', JSON.stringify(out.feet));
for (const j of out.joints.slice(0, 6)) console.log(JSON.stringify(j));
const worst = out.joints.map(j => ({ ...j, err: +(j.ang - j.tgt).toFixed(1) })).sort((a,b)=>Math.abs(b.err)-Math.abs(a.err)).slice(0,6);
console.log('WORST ERRORS'); for (const j of worst) console.log(JSON.stringify(j));
await browser.close();
