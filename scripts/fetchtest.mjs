import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
const out = await page.evaluate(async () => {
  try {
    const r = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: 'say hi in three words' }], max_tokens: 30 }),
    });
    const text = await r.text();
    return { status: r.status, body: text.slice(0, 200) };
  } catch (e) {
    return { error: String(e) };
  }
});
console.log(JSON.stringify(out));
await browser.close();
