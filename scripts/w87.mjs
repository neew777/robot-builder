import { chromium } from 'playwright-core';
// Determinism probe: identical inputs, fixed SIMULATED duration, sampled at fixed
// simulated checkpoints. Wall-clock sampling cannot compare two runs at different
// frame rates, which is what every earlier comparison this week did.
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await page.goto('http://localhost:4207/index.html?rbdebug=1&rbrot=1&v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
await page.locator('.bottom-nav button', { hasText: 'Pose' }).click();
await page.waitForTimeout(700);
await page.evaluate(() => { const l = [...document.querySelectorAll('label, button')].find((e) => /Rigid-body physics/i.test(e.textContent || '')); if (l) l.click(); });
// Settle for a fixed SIMULATED duration.
await page.waitForFunction(() => window.__rbDebug && window.__rbDebug.world && window.__rbDebug.world.clock() >= 9, null, { timeout: 60000 });
const out = await page.evaluate(async () => {
  // command a heading through the path that actually sets one
  const input = document.querySelector('#world-instruction');
  input.value = 'go to the corner';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const d = window.__rbDebug, w = d.world;
  const byName = new Map((d.project.links || []).map((l) => [l.name, l.id]));
  const root = w.bodies.get(byName.get('body')).body;
  const yawOf = () => { const f = { x: 0, y: 0, z: 1 }; root.quaternion.vmult(f, f); return (Math.atan2(f.y, f.x) * 180) / Math.PI; };
  const tiltOf = () => { const u = { x: -1, y: 0, z: 0 }; root.quaternion.vmult(u, u); return (Math.acos(Math.max(-1, Math.min(1, u.z))) * 180) / Math.PI; };
  // Start the command at the same gait phase every run: the robot's behaviour
  // depends on which phase of the cycle the instruction lands in, so a start
  // aligned to the frame is not the same start.
  await new Promise((res) => { const tick = () => {
    const c = w.clock();
    const ph = (c * 1000) % 2600;
    if (c >= 9 && ph < 25) return res();
    requestAnimationFrame(tick); }; tick(); });
  const t0 = w.clock(); const yaw0 = yawOf();
  const form = input.closest('form');
  if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const rows = []; let next = t0 + 2;
  await new Promise((res) => { const tick = () => {
    const c = w.clock();
    if (c >= next) { next += 2; rows.push({ t: +(c - t0).toFixed(1), yaw: +(yawOf() - yaw0).toFixed(2), tilt: +tiltOf().toFixed(1) }); }
    if (c - t0 > 26) return res();
    requestAnimationFrame(tick); }; tick(); });
  return rows;
});
console.log(JSON.stringify(out));
await browser.close();
