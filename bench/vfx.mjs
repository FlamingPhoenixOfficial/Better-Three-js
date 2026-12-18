// Runs the VFX test page in headless Chrome and prints real frame rates and stats
// for every test. Needs Chrome (set CHROME_PATH if it is not found).
//
// Usage: node bench/vfx.mjs [test ...]      (default: every test)
// Env: WARMUP (ms, default 2500), SECONDS (ms, default 5000), RUNS (default 1)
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

const WARMUP = Number(process.env.WARMUP ?? 2500);
const SECONDS = Number(process.env.SECONDS ?? 5000);
const RUNS = Math.max(1, Number(process.env.RUNS ?? 1));
const PORT = 9341;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (n) => Math.round(n).toLocaleString('en-US');

console.log('Building VFX test page...');
await build({ configFile: 'vite.bench.config.ts', logLevel: 'warn' });
const server = await preview({
  configFile: 'vite.bench.config.ts',
  preview: { port: 4174, strictPort: true },
});
const base = server.resolvedUrls.local[0];

const profile = mkdtempSync(join(tmpdir(), 'b3-vfx-'));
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
    const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    consoleErrors.push(d?.exception?.description ?? d?.text ?? 'exception');
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push(msg.params.entry.text);
  }
});
await new Promise((res, rej) => {
  ws.addEventListener('open', res);
  ws.addEventListener('error', rej);
});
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
await send('Runtime.enable');
await send('Log.enable');

// Read the list of tests from the page.
await send('Page.navigate', { url: `${base}vfx.html?t=${Date.now()}` });
let ids = null;
for (let i = 0; i < 100 && !ids; i++) {
  await sleep(200);
  ids = await evaluate('window.__vfx ? window.__vfx.tests : null');
}
if (!ids) {
  console.error('VFX page did not start.');
  for (const e of consoleErrors) console.error('  ' + e);
  await finish(1);
}
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const tests = wanted.length ? wanted : ids;
for (const id of tests) {
  if (!ids.includes(id)) {
    console.error(`Unknown test "${id}". Tests: ${ids.join(', ')}`);
    await finish(1);
  }
}

const rows = [];
let failed = 0;
for (const id of tests) {
  for (let run = 1; run <= RUNS; run++) {
    consoleErrors.length = 0;
    const url = `${base}vfx.html?test=${encodeURIComponent(id)}&warmup=${WARMUP}&seconds=${SECONDS}&run=${run}&t=${Date.now()}`;
    await send('Page.navigate', { url });
    let done = false;
    for (let i = 0; i < 400 && !done; i++) {
      await sleep(200);
      done = (await evaluate('window.vfxDone === true')) === true;
    }
    const info = await evaluate('window.vfxResult || null');
    const err = await evaluate('window.vfxError || null');
    const lostFlag = await evaluate('window.vfxLost === true');
    if (!done || !info || err) {
      failed++;
      console.error(`${id}: FAILED ${err ?? (done ? 'no result' : 'timed out')}`);
      for (const e of consoleErrors) console.error('  ' + e);
      continue;
    }
    if (info.lost || lostFlag || !info.width || !info.height) {
      failed++;
      console.error(`${id}: FAILED (device lost or empty canvas: ${info.width}x${info.height}, lost=${info.lost || lostFlag})`);
      continue;
    }
    rows.push(info);
    console.log(
      `${id.padEnd(12)} avg ${info.avgFps.toFixed(1).padStart(7)} FPS | ` +
      `rAF ${info.rafFps.toFixed(1).padStart(7)} | ` +
      `1% low ${info.lowFps.toFixed(1).padStart(7)} | ` +
      `${info.frameMs.toFixed(2).padStart(7)} ms/frame | ` +
      `GPU pass ${(info.gpuMs > 0 ? info.gpuMs.toFixed(2) : 'n/a').padStart(6)} ms | ` +
      `particles ${num(info.particles).padStart(9)}/${num(info.capacity).padStart(9)} | ` +
      `${info.drawCalls} draws | ${info.objects} objects | ${info.width}x${info.height}`,
    );
    for (const e of consoleErrors) console.error(`  ${id} console: ${e}`);
  }
}

if (rows.length > 0) {
  console.log(`\nAdapter: ${rows[0].adapter} (${rows[0].width}x${rows[0].height}, uncapped frame rate)`);
  console.log(`FPS = completed frames per second (GPU-synced). rAF = requestAnimationFrame ticks.`);
  console.log(`Warmup ${WARMUP} ms, measure ${SECONDS} ms per test.\n`);
  console.log('test          avg FPS     rAF FPS   1% low   ms/frame  GPU pass ms   particles / capacity');
  for (const r of rows) {
    console.log(
      `${r.id.padEnd(12)} ${r.avgFps.toFixed(1).padStart(8)} ${r.rafFps.toFixed(1).padStart(10)} ` +
      `${r.lowFps.toFixed(1).padStart(8)} ${r.frameMs.toFixed(2).padStart(10)} ` +
      `${(r.gpuMs > 0 ? r.gpuMs.toFixed(2) : 'n/a').padStart(11)}   ` +
      `${num(r.particles)} / ${num(r.capacity)}`,
    );
  }
  console.log('\nJSON ' + JSON.stringify(rows));
}
if (failed > 0) {
  console.error(`\n${failed} test run(s) failed.`);
  await finish(1);
}
console.log('\nAll VFX tests passed.');
await finish(0);
