// Builds the benchmark page, opens it in headless Chrome for both engines,
// and prints frame rates. Needs Chrome (set CHROME_PATH if it is not found).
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
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean).find((p) => existsSync(p));
if (!chrome) {
  console.error('Chrome not found. Set CHROME_PATH.');
  process.exit(1);
}

const RUNS = Number(process.env.RUNS ?? 2);
const PORT = 9340;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('Building benchmark page...');
await build({ configFile: 'vite.bench.config.ts', logLevel: 'warn' });
const server = await preview({ configFile: 'vite.bench.config.ts', preview: { port: 4174, strictPort: true } });
const url = server.resolvedUrls.local[0];

const profile = mkdtempSync(join(tmpdir(), 'b3-bench-'));
const browser = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--disable-frame-rate-limit', '--disable-gpu-vsync',
  '--window-size=1280,860', `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

async function finish(code) {
  browser.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still in use */ }
  server.httpServer.close();
  process.exit(code);
}

let list = null;
for (let i = 0; i < 60 && !list; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    const j = await r.json();
    if (j.some((t) => t.type === 'page')) list = j;
  } catch { /* not up yet */ }
  if (!list) await sleep(250);
}
if (!list) {
  console.error('Chrome did not start.');
  await finish(1);
}
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((res) => {
  const id = ++msgId;
  pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return r.result?.result?.value;
};
await send('Page.enable');

const engines = process.argv.slice(2).length ? process.argv.slice(2) : ['b3', 'three'];
const rows = [];
for (const engine of engines) {
  let accepted = 0;
  let attempts = 0;
  while (accepted < RUNS && attempts < RUNS + 4) {
    attempts++;
    await send('Page.navigate', { url: `${url}?engine=${engine}&run=${attempts}&t=${Date.now()}` });
    let done = false;
    for (let i = 0; i < 200 && !done; i++) {
      await sleep(200);
      done = (await evaluate('window.benchDone === true')) === true;
    }
    const info = await evaluate('window.bench || null');
    if (!done || !info) {
      console.error(`${engine} attempt ${attempts}: failed or timed out`, JSON.stringify(info));
      continue;
    }
    const valid = !info.lost && info.size && info.size[0] > 0 && info.size[1] > 0;
    if (!valid) {
      console.log(`${engine} attempt ${attempts}: discarded (lost context or empty canvas: ${JSON.stringify(info.size)}, lost=${info.lost})`);
      continue;
    }
    accepted++;
    rows.push(info);
    console.log(`${engine} run ${accepted}: ${info.fps.toFixed(1)} FPS, ${info.frameMs.toFixed(2)} ms/frame, setup ${Math.round(info.setupMs)} ms, canvas ${info.size.join('x')}`);
  }
  if (accepted === 0) {
    console.error(`${engine}: no valid run.`);
    await finish(1);
  }
}

ws.close();
console.log('\nAdapter: ' + rows[rows.length - 1].adapter + ` (${rows[0].width}x${rows[0].height}, uncapped frame rate)`);
for (const engine of engines) {
  const set = rows.filter((r) => r.engine === engine);
  const avgFps = set.reduce((s, r) => s + r.fps, 0) / set.length;
  console.log(`${engine.padEnd(6)} avg ${avgFps.toFixed(1)} FPS  [${set.map((r) => r.fps.toFixed(1)).join(', ')}]`);
}
console.log('\nJSON ' + JSON.stringify(rows));
await finish(0);
