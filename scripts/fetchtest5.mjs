import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
const out = await page.evaluate(async () => {
  const prompt = 'You are a six-legged robot. Speak in first person, two sentences. Joints: knee_front_l 0-70. To act end with a fenced actions block. Builder says: lift your front left knee to 30 degrees';
  const target = 'https://text.pollinations.ai/' + encodeURIComponent(prompt);
  const tries = [
    ['allorigins', 'https://api.allorigins.win/raw?url=' + encodeURIComponent(target)],
    ['corsproxy', 'https://corsproxy.io/?url=' + encodeURIComponent(target)],
    ['thingproxy', 'https://thingproxy.freeboard.io/fetch/' + target],
  ];
  const res = [];
  for (const [name, url] of tries) {
    try {
      const r = await fetch(url);
      const t = await r.text();
      res.push({ name, status: r.status, body: t.slice(0, 200) });
    } catch (e) {
      res.push({ name, error: String(e).slice(0, 120) });
    }
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
