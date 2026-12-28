import { chromium } from 'playwright-core';
const URL = 'http://localhost:4191/index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(2200);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(500);
await page.locator('.toggle input').first().check();
await page.waitForTimeout(2500);
const probe = async () => page.evaluate(() => {
  const d = window.__rbDebug; if (!d) return null;
  const { world, rootId, project } = d;
  const root = world.bodies.get(rootId).body;
  const feet = [...world.bodies.values()].filter(b => b.link.name.startsWith('foot_'));
  const legs = world.legs.map(l => ({
    key: l.key,
    hip: +(world.joints.find(j => j.joint.id === l.hip.joint.id) ? 0 : 0),
  }));
  return {
    root: [+root.position.x.toFixed(3), +root.position.y.toFixed(3), +root.position.z.toFixed(3)],
    feetZ: feet.map(f => ({ n: f.link.name, z: +f.body.position.z.toFixed(3) })),
    nLegs: world.legs.length,
    signs: world.legs.map(l => [l.key, l.hipSign, l.kneeSign, l.ankleSign]),
  };
});
console.log('standing', JSON.stringify(await probe()));
await page.waitForTimeout(2000);
console.log('standing2', JSON.stringify(await probe()));
await page.locator('.toggle input').nth(1).check();
for (let i = 0; i < 5; i++) { await page.waitForTimeout(800); console.log('walk', i, JSON.stringify(await probe())); }
console.log('errors', errs.slice(0,3));
await browser.close();
