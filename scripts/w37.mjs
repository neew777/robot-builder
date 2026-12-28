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

const out = await page.evaluate(() => {
  const d = window.__rbDebug;
  const p = d.project;
  const leg = 'front_l';
  const foot = (angles) => {
    const world = d.computeWorld(p, angles);
    for (const link of p.links) {
      if (link.name === `foot_${leg}`) {
        const t = world.get(link.id);
        return { x: +(t.position.x * 1000).toFixed(1), y: +(t.position.y * 1000).toFixed(1), z: +(t.position.z * 1000).toFixed(1) };
      }
    }
    return null;
  };
  const knee = p.joints.find((j) => j.name === `knee_${leg}`);
  const ankle = p.joints.find((j) => j.name === `ankle_${leg}`);
  const hip = p.joints.find((j) => j.name === `hip_${leg}`);
  const base = foot({});
  const k = foot({ [knee.id]: 20 });
  const a = foot({ [ankle.id]: 20 });
  const h = foot({ [hip.id]: 20 });
  return {
    leg,
    base,
    knee20: k, kneeDx: +(k.x - base.x).toFixed(1), kneeDz: +(k.z - base.z).toFixed(1),
    ankle20: a, ankleDx: +(a.x - base.x).toFixed(1), ankleDz: +(a.z - base.z).toFixed(1),
    hip20: h, hipDx: +(h.x - base.x).toFixed(1), hipDy: +(h.y - base.y).toFixed(1), hipDz: +(h.z - base.z).toFixed(1),
  };
});

console.log(JSON.stringify(out));
await browser.close();
