// VFX test page: runs one VFX scenario at a time with real frame rates and
// stats on screen. Pick a test with the buttons or ?test=<id>.
import { createGame, Cube, Plane, type Game, type Vfx } from 'better-three-js';

interface Built {
  vfx: Vfx[];
  update?: (dt: number, time: number) => void;
}

interface VfxTest {
  id: string;
  name: string;
  hint: string;
  build: (game: Game) => Built;
}

interface VfxResult {
  id: string;
  name: string;
  adapter: string;
  width: number;
  height: number;
  /** Completed frames per second (GPU-synced). This is the real frame rate. */
  avgFps: number;
  lowFps: number;
  frameMs: number;
  /** requestAnimationFrame tick rate, for comparison. */
  rafFps: number;
  gpuMs: number;
  particles: number;
  capacity: number;
  emitters: number;
  objects: number;
  drawCalls: number;
  frames: number;
  seconds: number;
  lost: boolean;
}

declare global {
  interface Window {
    vfxResult?: VfxResult;
    vfxDone?: boolean;
    vfxError?: string;
    vfxLost?: boolean;
    __vfx?: { tests: string[]; names: Record<string, string>; select: (id: string) => void };
  }
}

const params = new URLSearchParams(location.search);
const WARMUP_MS = Math.max(0, Number(params.get('warmup') ?? 2500));
const MEASURE_MS = Math.max(500, Number(params.get('seconds') ?? 5000));

const byId = (id: string): HTMLElement => document.getElementById(id)!;

function baseScene(game: Game, shadows: boolean): void {
  game.background(0x05070d);
  game.light({
    direction: [0.5, 1, 0.4],
    color: 0xffffff,
    intensity: 1.05,
    ambient: 0x2c3850,
    shadows,
    shadowExtent: 28,
  });
  game.world.spawn(Plane, { at: [0, 0, 0], scale: [90, 1, 90], color: 0x151d2c });
}

function sparkFountain(): VfxTest {
  return {
    id: 'sparks',
    name: 'Spark fountain',
    hint: '25,000 additive sparks from one emitter with gravity, drag and size fade. Three cubes for depth. Orbiting camera.',
    build(game) {
      baseScene(game, false);
      const w = game.world;
      for (const [x, z, h] of [[-3, -1, 2.2], [3, -2, 1.4], [0, -5, 2.8]]) {
        w.spawn(Cube, { at: [x, h / 2, z], scale: [1.2, h, 1.2], color: 0x2b3a55 });
      }
      const rig = game.cameras.thirdPerson([0, 2.4, 0], {
        distance: 11, height: 1.6, yaw: 0.5, pitch: 0.2, fov: 55,
      });
      const v = game.vfx({
        max: 25000, at: [0, 1.3, 0], spread: 0.25,
        velocity: [0, 6.2, 0], speed: 3.0,
        gravity: [0, -5.5, 0], drag: 0.9,
        life: [0.7, 1.6], size: [0.38, 0.06],
        color: [1.0, 0.6, 0.18, 1], colorEnd: [0.75, 0.06, 0.0, 0],
        intensity: 1.6, rate: 22000,
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.35; } };
    },
  };
}

function starCanvas(size = 64): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size * 0.46 : size * 0.14;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  return c;
}

function texturedSparks(): VfxTest {
  return {
    id: 'textured',
    name: 'Textured sparks',
    hint: '25,000 additive sparks using a star sprite texture from game.createTexture(). The default sprite is a soft round glow.',
    build(game) {
      baseScene(game, false);
      const tex = game.createTexture(starCanvas());
      const rig = game.cameras.thirdPerson([0, 2.4, 0], {
        distance: 11, height: 1.6, yaw: 0.5, pitch: 0.2, fov: 55,
      });
      const v = game.vfx({
        max: 25000, at: [0, 1.3, 0], spread: 0.25,
        velocity: [0, 6.2, 0], speed: 3.0,
        gravity: [0, -5.5, 0], drag: 0.9,
        life: [0.7, 1.6], size: [0.5, 0.08],
        color: [1.0, 0.75, 0.3, 1], colorEnd: [0.8, 0.1, 0.05, 0],
        intensity: 1.6, rate: 22000, texture: tex,
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.35; } };
    },
  };
}

function fireworks(): VfxTest {
  return {
    id: 'fireworks',
    name: 'Fireworks (12 emitters)',
    hint: '12 burst emitters x 8,000 particles (96,000 max). Random bursts with gravity, drag, and color changes per launch.',
    build(game) {
      baseScene(game, false);
      const palette: [number, number, number][] = [
        [1, 0.35, 0.25], [1, 0.8, 0.25], [0.3, 0.85, 1],
        [0.65, 0.4, 1], [0.35, 1, 0.6], [1, 0.4, 0.75],
      ];
      const emitters: Vfx[] = [];
      for (let i = 0; i < 12; i++) {
        emitters.push(game.vfx({
          max: 8000, at: [0, 8, 0], spread: 0.3,
          velocity: [0, 2.2, 0], speed: 8.5,
          gravity: [0, -7.5, 0], drag: 1.3,
          life: [1.1, 2.3], size: [0.46, 0.08],
          color: palette[i % palette.length], colorEnd: [0.15, 0.1, 0.4, 0],
          intensity: 1.8, rate: 0,
        }));
      }
      let timer = 0;
      const rig = game.cameras.topDown([0, 6, 0], { height: 22, back: 26, yaw: 0.4, fov: 55 });
      return {
        vfx: emitters,
        update(dt) {
          rig.yaw += dt * 0.12;
          timer += dt;
          while (timer >= 0.22) {
            timer -= 0.22;
            const v = emitters[Math.floor(Math.random() * emitters.length)];
            const c = palette[Math.floor(Math.random() * palette.length)];
            const ang = Math.random() * Math.PI * 2;
            const rad = 4 + Math.random() * 10;
            v.set({
              at: [Math.cos(ang) * rad, 6 + Math.random() * 6, Math.sin(ang) * rad],
              color: c,
              colorEnd: [c[0] * 0.25, c[1] * 0.2, c[2] * 0.35, 0],
            });
            v.burst(8000);
          }
        },
      };
    },
  };
}

function smoke(): VfxTest {
  return {
    id: 'smoke',
    name: 'Smoke (alpha blend)',
    hint: '40,000 soft alpha-blended smoke puffs with large overdraw. Exercises the alpha blend path.',
    build(game) {
      baseScene(game, false);
      const rig = game.cameras.thirdPerson([0, 3, 0], {
        distance: 24, height: 3, yaw: 0.3, pitch: 0.12, fov: 55,
      });
      const v = game.vfx({
        max: 40000, at: [0, 1.4, 0], spread: 5.0,
        velocity: [0, 1.0, 0], speed: 1.0,
        gravity: [0, 0.2, 0], drag: 0.25,
        life: [2.6, 5.4], size: [1.1, 3.2],
        color: [0.45, 0.52, 0.66, 0.06], colorEnd: [0.15, 0.18, 0.26, 0],
        blend: 'alpha', rate: 10000,
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.1; } };
    },
  };
}

function smokeSorted(): VfxTest {
  return {
    id: 'smoke-sorted',
    name: 'Smoke (depth-sorted)',
    hint: 'Same 40,000 alpha puffs as Smoke, with sort: true. A compute bucket sort orders particles far to near before drawing.',
    build(game) {
      baseScene(game, false);
      const rig = game.cameras.thirdPerson([0, 3, 0], {
        distance: 24, height: 3, yaw: 0.3, pitch: 0.12, fov: 55,
      });
      const v = game.vfx({
        max: 40000, at: [0, 1.4, 0], spread: 5.0,
        velocity: [0, 1.0, 0], speed: 1.0,
        gravity: [0, 0.2, 0], drag: 0.25,
        life: [2.6, 5.4], size: [1.1, 3.2],
        color: [0.45, 0.52, 0.66, 0.06], colorEnd: [0.15, 0.18, 0.26, 0],
        blend: 'alpha', rate: 10000, sort: true,
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.1; } };
    },
  };
}

function vortex(): VfxTest {
  return {
    id: 'vortex',
    name: 'Vortex (spin + turbulence)',
    hint: '250,000 GPU particles with per-particle billboard rotation, continuous spin and procedural force-field turbulence.',
    build(game) {
      baseScene(game, false);
      const rig = game.cameras.topDown([0, 3, 0], { height: 25, back: 22, yaw: 0.2, fov: 55 });
      const v = game.vfx({
        max: 250_000, at: [0, 3, 0], spread: 8, shape: 'cone', coneAngle: Math.PI / 3,
        velocity: [0, 1.1, 0], speed: 1.7,
        gravity: [0, -0.25, 0], drag: 0.18,
        life: [2.2, 4.2], size: [0.18, 0.035],
        rotation: [-Math.PI, Math.PI], spin: 2.8, turbulence: 2.1,
        color: [0.15, 0.85, 1, 0.9], colorEnd: [0.7, 0.15, 1, 0],
        intensity: 1.15, blend: 'add',
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.14; } };
    },
  };
}

function battle(): VfxTest {
  return {
    id: 'battle',
    name: 'Battle scene (mixed)',
    hint: 'Shadowed cubes + 3 sparks emitters (90,000 max) + orbiting top-down camera. A full game-like frame.',
    build(game) {
      baseScene(game, true);
      const w = game.world;
      let s = 12345;
      const rnd = (): number => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      let cubes = 0;
      for (let i = 0; i < 300; i++) {
        const x = (rnd() - 0.5) * 46;
        const z = (rnd() - 0.5) * 46;
        const size = 0.8 + rnd() * 1.2;
        const h = 0.8 + rnd() * 2.6;
        if (Math.hypot(x, z) < 5) continue;
        w.spawn(Cube, {
          at: [x, h / 2, z],
          scale: [size, h, 0.8 + rnd() * 1.2],
          color: [0.22 + rnd() * 0.25, 0.3 + rnd() * 0.25, 0.42 + rnd() * 0.3],
        });
        cubes++;
      }
      if (cubes === 0) throw new Error('Battle scene made no cubes.');
      const rig = game.cameras.topDown([0, 1.5, 0], { height: 24, back: 24, yaw: 0.3, fov: 55 });
      const fire = game.vfx({
        max: 50000, at: [0, 1.5, 0], spread: 1.2,
        velocity: [0, 5.5, 0], speed: 3.2,
        gravity: [0, -6, 0], drag: 0.8,
        life: [0.6, 1.5], size: [0.4, 0.06],
        color: [1, 0.55, 0.15, 1], colorEnd: [0.8, 0.08, 0, 0], intensity: 1.5,
      });
      const ice = game.vfx({
        max: 20000, at: [-8, 1, -4], spread: 0.5,
        velocity: [0, 4.5, 0], speed: 2.8,
        gravity: [0, -4.5, 0], drag: 0.7,
        life: [0.8, 1.6], size: [0.3, 0.05],
        color: [0.25, 0.8, 1, 1], colorEnd: [0.1, 0.2, 0.9, 0], intensity: 1.6,
      });
      const ember = game.vfx({
        max: 20000, at: [8, 1, -4], spread: 0.5,
        velocity: [0, 4.5, 0], speed: 2.8,
        gravity: [0, -4.5, 0], drag: 0.7,
        life: [0.8, 1.6], size: [0.3, 0.05],
        color: [1, 0.35, 0.5, 1], colorEnd: [0.6, 0.05, 0.3, 0], intensity: 1.6,
      });
      return {
        vfx: [fire, ice, ember],
        update: (dt) => { rig.yaw += dt * 0.2; },
      };
    },
  };
}

function scaleTest(label: string, max: number): VfxTest {
  return {
    id: `scale-${label}`,
    name: `${label} particles`,
    hint: `${max.toLocaleString('en-US')} additive sparks in ONE emitter: one compute pass, one indirect draw call. Orbiting top-down camera.`,
    build(game) {
      baseScene(game, false);
      const rig = game.cameras.topDown([0, 4, 0], { height: 24, back: 22, yaw: 0.2, fov: 55 });
      // Lower per-particle brightness as the count grows so the cloud stays readable.
      const intensity = 1.25 * Math.pow(Math.min(1, 100000 / max), 0.6);
      const v = game.vfx({
        max, at: [0, 4, 0], spread: 10,
        velocity: [0, 1.2, 0], speed: 2.4,
        gravity: [0, -0.8, 0], drag: 0.5,
        life: [1.0, 2.0], size: [0.24, 0.04],
        color: [0.3, 0.75, 1.0, 1], colorEnd: [0.65, 0.15, 1.0, 0], intensity,
      });
      return { vfx: [v], update: (dt) => { rig.yaw += dt * 0.18; } };
    },
  };
}

const TESTS: VfxTest[] = [
  sparkFountain(),
  texturedSparks(),
  fireworks(),
  smoke(),
  smokeSorted(),
  battle(),
  vortex(),
  scaleTest('10k', 10_000),
  scaleTest('50k', 50_000),
  scaleTest('100k', 100_000),
  scaleTest('250k', 250_000),
  scaleTest('500k', 500_000),
  scaleTest('1m', 1_000_000),
  scaleTest('2m', 2_000_000),
];

let game!: Game;
let current: VfxTest | null = null;
let built: Built | null = null;
let stopUpdate: (() => void) | null = null;
let adapter = 'unknown';
let lost = false;
let switchToken = 0;
let phase: 'warming' | 'measuring' | 'done' = 'warming';
let testStart = 0;
let measureStart = 0;
let lastHud = 0;
let gpuSamples: number[] = [];
let recentDone: number[] = [];
let doneFrames = 0;
let doneIntervals: number[] = [];
let lastDone = 0;
let rafFrames = 0;
let measured: VfxResult | null = null;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

function updateHud(now: number, force = false): void {
  if (!current || !game) return;
  if (!force && now - lastHud < 200) return;
  lastHud = now;
  while (recentDone.length > 0 && recentDone[0] < now - 1000) recentDone.shift();
  let fps = 0;
  let ms = 0;
  let low = 0;
  if (recentDone.length > 1) {
    const span = recentDone[recentDone.length - 1] - recentDone[0];
    if (span > 0) {
      fps = ((recentDone.length - 1) * 1000) / span;
      ms = span / (recentDone.length - 1);
      const diffs: number[] = [];
      for (let i = 1; i < recentDone.length; i++) diffs.push(recentDone[i] - recentDone[i - 1]);
      diffs.sort((a, b) => a - b);
      const p99 = percentile(diffs, 0.99);
      low = p99 > 0 ? 1000 / p99 : 0;
    }
  }
  const gpu = game.renderer.gpuMs;
  byId('fps-num').textContent = fps > 0 ? fps.toFixed(0) : '--';
  byId('sub').textContent = `${ms > 0 ? ms.toFixed(2) : '--'} ms · 1% low ${low > 0 ? low.toFixed(0) : '--'} · GPU ${gpu > 0 ? `${gpu.toFixed(2)} ms` : '--'}`;

  const emitters = built?.vfx ?? [];
  const live = emitters.reduce((s, v) => s + v.live, 0);
  const cap = emitters.reduce((s, v) => s + v.max, 0);
  byId('s-particles').textContent = `${live.toLocaleString('en-US')} / ${cap.toLocaleString('en-US')}`;
  byId('s-emitters').textContent = String(emitters.length);
  byId('s-draws').textContent = String(game.renderer.drawCalls);
  byId('s-objects').textContent = String(game.world.count);
  byId('s-res').textContent = `${game.canvas.width} × ${game.canvas.height}`;
  byId('s-gpu').textContent = gpu > 0 ? `${gpu.toFixed(2)} ms` : 'not available';

  if (measured) {
    byId('measure').textContent =
      `Measured ${measured.seconds.toFixed(1)} s: ${measured.avgFps.toFixed(1)} FPS (GPU-synced) · ` +
      `1% low ${measured.lowFps.toFixed(1)} · ${measured.frameMs.toFixed(2)} ms/frame` +
      (measured.gpuMs > 0 ? ` · GPU pass ${measured.gpuMs.toFixed(2)} ms` : '');
  } else if (phase === 'measuring') {
    byId('measure').textContent = `Measuring ${(MEASURE_MS / 1000).toFixed(1)} s...`;
  } else if (phase === 'warming') {
    byId('measure').textContent = `Warming up ${(WARMUP_MS / 1000).toFixed(1)} s...`;
  } else {
    byId('measure').textContent = 'Finalizing...';
  }
}

async function finishMeasure(now: number): Promise<void> {
  if (phase !== 'measuring') return;
  phase = 'done';
  const token = switchToken;
  const elapsed = Math.max(0.001, (now - measureStart) / 1000);
  const n = doneFrames;
  const avgFps = n / elapsed;
  const frameMs = n > 0 ? (elapsed * 1000) / n : 0;
  const sorted = doneIntervals.slice().sort((a, b) => a - b);
  const p99 = percentile(sorted, 0.99);
  const lowFps = p99 > 0 ? 1000 / p99 : 0;
  const rafFps = rafFrames / elapsed;
  const gpuMs = gpuSamples.length
    ? gpuSamples.reduce((s, v) => s + v, 0) / gpuSamples.length
    : 0;
  // Let the GPU finish queued frames so the live particle counts are current.
  try {
    await game.renderer.device.queue.onSubmittedWorkDone();
  } catch { /* device lost */ }
  await new Promise((r) => setTimeout(r, 80));
  if (token !== switchToken) return;
  const emitters = built?.vfx ?? [];
  measured = {
    id: current!.id,
    name: current!.name,
    adapter,
    width: game.canvas.width,
    height: game.canvas.height,
    avgFps,
    lowFps,
    frameMs,
    rafFps,
    gpuMs,
    particles: emitters.reduce((s, v) => s + v.live, 0),
    capacity: emitters.reduce((s, v) => s + v.max, 0),
    emitters: emitters.length,
    objects: game.world.count,
    drawCalls: game.renderer.drawCalls,
    frames: n,
    seconds: elapsed,
    lost,
  };
  window.vfxResult = measured;
  window.vfxDone = true;
  updateHud(performance.now(), true);
}

function onFrameDone(t: number): void {
  recentDone.push(t);
  if (phase === 'measuring') {
    doneFrames++;
    if (lastDone > 0) doneIntervals.push(t - lastDone);
    lastDone = t;
  }
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  if (!game || !current) return;
  // The game loop drew this frame just before this callback. Wait for the GPU
  // to finish it, so the frame rate and 1% low are real completed-frame rates.
  game.renderer.device.queue.onSubmittedWorkDone()
    .then(() => onFrameDone(performance.now()))
    .catch(() => { /* device lost */ });
  if (phase === 'warming' && now - testStart >= WARMUP_MS) {
    phase = 'measuring';
    measureStart = now;
    gpuSamples = [];
    doneFrames = 0;
    doneIntervals = [];
    lastDone = 0;
    rafFrames = 0;
  }
  if (phase === 'measuring') {
    rafFrames++;
    const gpu = game.renderer.gpuMs;
    if (gpu > 0) gpuSamples.push(gpu);
    if (now - measureStart >= MEASURE_MS) void finishMeasure(now);
  }
  updateHud(now);
}

function switchTest(id: string): void {
  const test = TESTS.find((t) => t.id === id) ?? TESTS[0];
  current = test;
  window.vfxDone = false;
  window.vfxResult = undefined;
  window.vfxError = undefined;
  measured = null;
  if (stopUpdate) {
    stopUpdate();
    stopUpdate = null;
  }
  if (built) {
    for (const v of built.vfx) v.dispose();
    built = null;
  }
  game.world.clear();
  for (const b of document.querySelectorAll<HTMLButtonElement>('.test')) {
    b.classList.toggle('active', b.dataset.id === test.id);
  }
  byId('hint').textContent = test.hint;
  try {
    built = test.build(game);
    if (built.update) stopUpdate = game.onUpdate(built.update);
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    window.vfxError = msg;
    window.vfxDone = true;
    byId('hint').textContent = `Failed: ${msg}`;
    return;
  }
  phase = 'warming';
  switchToken++;
  testStart = performance.now();
  measureStart = 0;
  lastHud = 0;
  gpuSamples = [];
  recentDone = [];
  doneFrames = 0;
  doneIntervals = [];
  lastDone = 0;
  rafFrames = 0;
  updateHud(testStart, true);
}

async function main(): Promise<void> {
  const bar = byId('tests');
  for (const t of TESTS) {
    const b = document.createElement('button');
    b.className = 'test';
    b.dataset.id = t.id;
    b.textContent = t.name;
    b.addEventListener('click', () => {
      b.blur();
      if (current?.id !== t.id) switchTest(t.id);
    });
    bar.appendChild(b);
  }
  try {
    game = await createGame({ canvas: byId('view') as HTMLCanvasElement, background: 0x05070d });
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    window.vfxError = msg;
    window.vfxDone = true;
    byId('hint').textContent = `WebGPU is not available: ${msg}`;
    return;
  }
  void game.renderer.device.lost.then(() => {
    lost = true;
    window.vfxLost = true;
  });
  game.renderer.device.addEventListener('uncapturederror', (ev) => {
    console.error('GPU error:', (ev as GPUUncapturedErrorEvent).error.message);
  });
  try {
    const a = await navigator.gpu.requestAdapter();
    const info = a?.info;
    if (info) adapter = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ');
  } catch { /* keep "unknown" */ }
  byId('s-adapter').textContent = adapter;
  window.__vfx = {
    tests: TESTS.map((t) => t.id),
    names: Object.fromEntries(TESTS.map((t) => [t.id, t.name])),
    select: (id) => switchTest(id),
  };
  game.start();
  requestAnimationFrame(loop);
  switchTest(params.get('test') ?? TESTS[0].id);
}

void main();
