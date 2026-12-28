import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(3000);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(400);
await page.locator('label.toggle', { hasText: 'Rigid-body physics' }).locator('input').check();
await page.waitForTimeout(1500);

const info = await page.evaluate(() => {
  const d = window.__rbDebug;
  const w = d.world;
  const actuated = w.joints.filter((j) => j.actuated);
  const sample = actuated.slice(0, 3).map((j) => ({
    name: j.joint.name,
    type: j.joint.type,
    kp: +j.kp.toFixed(2),
    kd: +j.kd.toFixed(2),
    maxTorque: +j.maxTorque.toFixed(1),
    effortLimit: j.joint.limits.effort,
    velocityLimit: j.joint.limits.velocity,
  }));
  const masses = [...w.bodies.values()].map((lb) => ({ name: lb.link.name, mass: lb.body.mass }));
  return {
    actuatedCount: actuated.length,
    sample,
    totalMass: +masses.reduce((a, b) => a + b.mass, 0).toFixed(2),
    heaviest: masses.sort((a, b) => b.mass - a.mass).slice(0, 3),
    solver: w.world.solver.constructor.name,
    iterations: w.world.solver.iterations,
    tolerance: w.world.solver.tolerance,
    dt: w.world.dt,
    allowSleep: w.world.allowSleep,
    broadphase: w.world.broadphase.constructor.name,
    contactStiffness: w.world.defaultContactMaterial.contactEquationStiffness,
    contactRelaxation: w.world.defaultContactMaterial.contactEquationRelaxation,
    friction: w.world.defaultContactMaterial.friction,
    restitution: w.world.defaultContactMaterial.restitution,
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
