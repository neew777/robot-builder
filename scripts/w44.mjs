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
  const q = rb.quaternion;
  // local up is -X
  const rot = (v) => {
    const { x, y, z, w: qw } = q;
    const ix = qw * v.x + y * v.z - z * v.y;
    const iy = qw * v.y + z * v.x - x * v.z;
    const iz = qw * v.z + x * v.y - y * v.x;
    const iw = -x * v.x - y * v.y - z * v.z;
    return { x: ix * qw + iw * -x + iy * -z - iz * -y,
             y: iy * qw + iw * -y + iz * -x - ix * -z,
             z: iz * qw + iw * -z + ix * -y - iy * -x };
  };
  const up = rot({ x: -1, y: 0, z: 0 });
  const fwd = rot({ x: 0, y: 0, z: 1 });
  const tilt = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
  const roll = (Math.atan2(up.y, up.z) * 180) / Math.PI;
  const pitch = (Math.atan2(-up.x, up.z) * 180) / Math.PI;
  const yaw = (Math.atan2(fwd.y, fwd.x) * 180) / Math.PI;
  const feet = entries.filter(([, lb]) => /foot/i.test(lb.link.name || ''))
    .map(([, lb]) => ({ n: lb.link.name, z: +(lb.body.position.z*1000).toFixed(1) }));
  // per-foot normal force from contacts
  const forces = {};
  for (const c of w.world.contacts) {
    for (const [bi, b] of [[c.bi, c.bi], [c.bj, c.bj]]) {
      const lb = [...w.bodies.values()].find((v) => v.body.id === b);
      if (lb && /foot/i.test(lb.link.name || '')) {
        // contact force magnitude along z is not directly available; count contacts instead
        forces[lb.link.name] = (forces[lb.link.name] || 0) + 1;
      }
    }
  }
  let mass = 0, cx = 0, cy = 0, cz = 0;
  for (const [, lb] of entries) { mass += lb.body.mass; cx += lb.body.mass*lb.body.position.x; cy += lb.body.mass*lb.body.position.y; cz += lb.body.mass*lb.body.position.z; }
  const joints = w.joints.map((jl, i) => ({ n: dbg.joints[i].name, ang: +dbg.joints[i].angle.toFixed(2), tgt: +(dbg.joints[i].target*57.3).toFixed(2) }))
    .filter((j) => /^(hip|knee|ankle)_/.test(j.n)).map((j) => ({ ...j, err: +(j.ang - j.tgt).toFixed(2) }));
  return { bodyZ: +(rb.position.z*1000).toFixed(1), tilt: +tilt.toFixed(2), roll: +roll.toFixed(2), pitch: +pitch.toFixed(2), yaw: +yaw.toFixed(2),
    com: [+(cx/mass*1000).toFixed(1), +(cy/mass*1000).toFixed(1), +(cz/mass*1000).toFixed(1)], mass: +mass.toFixed(2),
    feet, contactCounts: forces, joints };
});
console.log('bodyZ', out.bodyZ, 'tilt', out.tilt, 'roll', out.roll, 'pitch', out.pitch, 'yaw', out.yaw);
console.log('CoM mm', out.com, 'mass', out.mass);
console.log('feet', JSON.stringify(out.feet));
console.log('contact counts', JSON.stringify(out.contactCounts));
console.log('joints');
for (const j of out.joints) console.log(' ', j.n, 'ang', j.ang, 'err', j.err);
await browser.close();
