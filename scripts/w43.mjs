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
  const d = window.__rbDebug;
  const m = d.computeWorld(d.project, {});
  const feet = d.project.links.filter((l) => /^foot_/.test(l.name)).map((l) => {
    const p = m.get(l.id)?.position;
    return { name: l.name, x: +(p.x*1000).toFixed(1), y: +(p.y*1000).toFixed(1), z: +(p.z*1000).toFixed(1) };
  });
  const root = m.get(d.project.rootLinkId);
  const ankle = d.project.links.filter((l) => /^ankle_|^knee_|^thigh_/.test(l.name)).map((l) => {
    const p = m.get(l.id)?.position; return { name: l.name, z: +(p.z*1000).toFixed(1) };
  });
  const q = root.quaternion;
  const rot = (v) => {
    const { x, y, z, w: qw } = q;
    const ix = qw * v.x + y * v.z - z * v.y, iy = qw * v.y + z * v.x - x * v.z, iz = qw * v.z + x * v.y - y * v.x;
    const iw = -x * v.x - y * v.y - z * v.z;
    return { x: ix * qw + iw * -x + iy * -z - iz * -y, y: iy * qw + iw * -y + iz * -x - ix * -z, z: iz * qw + iw * -z + ix * -y - iy * -x };
  };
  const up = rot({ x: -1, y: 0, z: 0 });
  return { feet, ankle: ankle.slice(0, 8), rootZ: +(root.position.z*1000).toFixed(1),
    up: [+up.x.toFixed(4), +up.y.toFixed(4), +up.z.toFixed(4)],
    tiltDeg: +((Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI).toFixed(2),
    pitchDeg: +((Math.atan2(-up.x, up.z) * 180) / Math.PI).toFixed(2),
    rollDeg: +((Math.atan2(up.y, up.z) * 180) / Math.PI).toFixed(2) };
});
console.log(JSON.stringify(out, null, 1).slice(0, 3000));
await browser.close();
