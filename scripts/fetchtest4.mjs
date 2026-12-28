import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
const out = await page.evaluate(async () => {
  const prompt = [
    'You are the mind of a six-legged robot. Speak in first person, two sentences.',
    'Joints you can drive: hip_front_l, knee_front_l (0 to 70 degrees), ankle_front_l.',
    'To act, end your reply with a fenced block exactly like:',
    '```actions',
    '[{"kind":"set_joint","joint":"knee_front_l","degrees":30}]',
    '```',
    'Kinds: set_joint, go_to_pose, walk, stop.',
    'Builder says: lift your front left knee to 30 degrees',
  ].join('\n');
  const url = 'https://text.pollinations.ai/' + encodeURIComponent(prompt);
  const r = await fetch(url);
  const t = await r.text();
  return { status: r.status, len: url.length, text: t.slice(0, 700) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
