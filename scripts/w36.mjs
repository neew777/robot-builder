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
  const legs = ['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'];
  const footZ = (angles) => {
    const world = d.computeWorld(p, angles);
    const res = {};
    for (const link of p.links) {
      if (!/^foot_/.test(link.name)) continue;
      const t = world.get(link.id);
      if (t) res[link.name.replace('foot_', '')] = +(t.position.z * 1000).toFixed(1);
    }
    return res;
  };
  const base = footZ({});
  const rows = {};
  for (const leg of legs) {
    const knee = p.joints.find((j) => j.name === `knee_${leg}`);
    const ankle = p.joints.find((j) => j.name === `ankle_${leg}`);
    const knee20 = footZ({ [knee.id]: 20 })[leg];
    const ankle20 = footZ({ [ankle.id]: 20 })[leg];
    rows[leg] = {
      base_mm: base[leg],
      knee_plus20_mm: knee20,
      knee_rise_mm: +(knee20 - base[leg]).toFixed(1),
      ankle_plus20_mm: ankle20,
      ankle_rise_mm: +(ankle20 - base[leg]).toFixed(1),
    };
  }
  return { rows, base };
});

console.log(JSON.stringify(out.rows, null, 1));
await browser.close();
