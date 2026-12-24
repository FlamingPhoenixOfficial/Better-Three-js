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

const RUNS = Math.max(3, Number(process.env.RUNS ?? 3) || 3);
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
const accepted = new Map(engines.map((engine) => [engine, 0]));
const attempts = new Map(engines.map((engine) => [engine, 0]));
for (let round = 0; round < RUNS; round++) {
  // Alternate engine order each round to reduce systematic warm-up/thermal bias.
  const order = round % 2 === 0 ? engines : [...engines].reverse();
  for (const engine of order) {
    if (accepted.get(engine) >= RUNS) continue;
    let validRun = false;
    while (!validRun && attempts.get(engine) < RUNS + 4) {
      const attempt = attempts.get(engine) + 1;
      attempts.set(engine, attempt);
      await send('Page.navigate', { url: `${url}?engine=${engine}&run=${attempt}&t=${Date.now()}` });
      let done = false;
      for (let i = 0; i < 200 && !done; i++) {
        await sleep(200);
        done = (await evaluate('window.benchDone === true')) === true;
      }
      const info = await evaluate('window.bench || null');
      if (!done || !info) {
        console.error(`${engine} attempt ${attempt}: failed or timed out`, JSON.stringify(info));
        continue;
      }
      const valid = !info.lost && info.size && info.size[0] > 0 && info.size[1] > 0;
      if (!valid) {
        console.log(`${engine} attempt ${attempt}: discarded (lost context or empty canvas: ${JSON.stringify(info.size)}, lost=${info.lost})`);
        continue;
      }
      validRun = true;
      accepted.set(engine, accepted.get(engine) + 1);
      rows.push(info);
      const cpu = Number.isFinite(info.cpuRenderMs) ? `, CPU ${info.cpuRenderMs.toFixed(2)} ms` : '';
      const gpu = info.gpuTimingSupported && Number.isFinite(info.gpuMs)
        ? `, GPU ${info.gpuMs.toFixed(2)} ms (cull ${(info.gpuCullMs ?? 0).toFixed(2)} / shadow ${(info.gpuShadowMs ?? 0).toFixed(2)} / main ${(info.gpuMainMs ?? 0).toFixed(2)})`
        : ', GPU timing unavailable';
      console.log(`${engine} run ${accepted.get(engine)}: ${info.fps.toFixed(1)} FPS, ${info.frameMs.toFixed(2)} ms/frame${cpu}${gpu}, canvas ${info.size.join('x')}`);
    }
    if (!validRun) {
      console.error(`${engine}: only ${accepted.get(engine)} valid runs after ${attempts.get(engine)} attempts.`);
      await finish(1);
    }
  }
}

ws.close();
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
console.log('\nBenchmark protocol: 50,000 instanced cubes, no shadows, same scene transforms, uncapped frame rate, 2 s warm-up + 5 s sample, alternating engine order.');
for (const engine of engines) {
  const set = rows.filter((row) => row.engine === engine);
  const fps = median(set.map((row) => row.fps));
  const frameMs = median(set.map((row) => row.frameMs));
  const cpu = set.map((row) => row.cpuRenderMs).filter(Number.isFinite);
  const gpu = set.filter((row) => row.gpuTimingSupported && Number.isFinite(row.gpuMs)).map((row) => row.gpuMs);
  console.log(`${engine.padEnd(6)} API ${set[0].api ?? 'unknown'} · median ${fps.toFixed(1)} FPS · ${frameMs.toFixed(2)} ms/frame · CPU ${cpu.length ? median(cpu).toFixed(2) + ' ms' : 'n/a'} · GPU ${gpu.length ? median(gpu).toFixed(2) + ' ms' : 'not available'}`);
  console.log(`       adapter: ${set[0].adapter}; samples: ${set.length}; draw calls: ${set[0].drawCalls ?? 'n/a'}; batches: ${set[0].batches ?? 'n/a'}; candidate instances: ${set[0].instances ?? 'n/a'}; triangles: ${set[0].triangles ?? 'n/a'}`);
}
const b3 = rows.filter((row) => row.engine === 'b3');
const three = rows.filter((row) => row.engine === 'three');
if (b3.length && three.length) {
  const ratio = median(b3.map((row) => row.fps)) / median(three.map((row) => row.fps));
  console.log(`\nMedian FPS ratio (WebGPU engine / Three.js WebGL): ${ratio.toFixed(2)}x. Treat this as a workload-specific API comparison, not a universal engine ranking; GPU timestamp timing is not directly comparable when Three.js lacks a timer-query extension.`);
}
console.log('\nJSON ' + JSON.stringify(rows));
await finish(0);
