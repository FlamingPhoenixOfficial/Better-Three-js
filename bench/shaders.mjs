// Compile and dispatch WGSL shader variants in headless Chrome using WebGPU.
// Usage: npm run bench:shaders
// Env: CHROME_PATH, VARIANTS (default 24), DISPATCHES (default 16)
import { build, preview } from 'vite';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean).find((p) => existsSync(p));
if (!chrome) {
  console.error('Chrome not found. Set CHROME_PATH.');
  process.exit(1);
}
const port = 9342;
const profile = mkdtempSync(join(tmpdir(), 'b3-shaders-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
console.log('Building WGSL shader benchmark…');
await build({ configFile: 'vite.bench.config.ts', logLevel: 'warn' });
const server = await preview({ configFile: 'vite.bench.config.ts', preview: { port: 4175, strictPort: true } });
const base = server.resolvedUrls.local[0];
const browser = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1280,860',
  `--remote-debugging-port=${port}`, '--remote-allow-origins=*',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });
const finish = (code) => {
  browser.kill();
  server.httpServer.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
};
try {
  let pages = null;
  for (let i = 0; i < 80 && !pages; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await response.json();
      pages = list.find((item) => item.type === 'page');
    } catch {}
    if (!pages) await sleep(250);
  }
  if (!pages) throw new Error('Chrome did not start.');
  const ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const requestId = ++id;
    pending.set(requestId, resolve);
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (response.result?.exceptionDetails) throw new Error(response.result.exceptionDetails.text);
    return response.result?.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  const url = `${base}shaders.html?variants=${Number(process.env.VARIANTS ?? 24)}&dispatches=${Number(process.env.DISPATCHES ?? 16)}&t=${Date.now()}`;
  await send('Page.navigate', { url });
  let done = false;
  for (let i = 0; i < 400 && !done; i++) {
    await sleep(200);
    done = await evaluate('window.shaderBenchDone === true');
  }
  const error = await evaluate('window.shaderBenchError || null');
  const result = await evaluate('window.shaderBenchResult || null');
  if (!done || error || !result) throw new Error(error ?? 'Shader benchmark timed out or returned no result.');
  console.log(JSON.stringify(result, null, 2));
  console.log('\nShader benchmark completed.');
  ws.close();
  finish(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  finish(1);
}
