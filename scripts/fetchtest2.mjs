import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://localhost:4191/index.html', { waitUntil: 'load' });
const tests = [
  ['pollinations GET', 'https://text.pollinations.ai/say%20hi%20in%20three%20words', {}],
  ['pawan cosmosrp', 'https://api.pawan.krd/cosmosrp/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'cosmosrp', messages: [{ role: 'user', content: 'hi' }] }) }],
  ['deepinfra', 'https://api.deepinfra.com/v1/openai/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'meta-llama/Meta-Llama-3.1-8B-Instruct', messages: [{ role: 'user', content: 'hi' }], max_tokens: 10 }) }],
];
const out = [];
for (const [name, url, opts] of tests) {
  try {
    const r = await fetch(url, opts);
    const t = await r.text();
    out.push({ name, status: r.status, body: t.slice(0, 120) });
  } catch (e) {
    out.push({ name, error: String(e).slice(0, 120) });
  }
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
