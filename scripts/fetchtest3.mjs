import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
const out = await page.evaluate(async () => {
  const system = 'You are the mind of a six-legged robot with joints hip_front_l, knee_front_l (0-70 deg), ankle_front_l. Speak in first person, two sentences. To act, end with a fenced block: ```actions [{"kind":"set_joint","joint":"knee_front_l","degrees":30}] ``` Kinds: set_joint, go_to_pose, walk, stop.';
  const user = 'lift your front left knee to 30 degrees';
  const url = 'https://text.pollinations.ai/' + encodeURIComponent(user) + '?model=openai&system=' + encodeURIComponent(system);
  const r = await fetch(url);
  const t = await r.text();
  return { status: r.status, len: url.length, text: t.slice(0, 600) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
