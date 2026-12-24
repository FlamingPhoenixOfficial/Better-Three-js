// Demo playground for the docs site. Runs the library straight from source.
import { initFeatureLabs } from './labs';

import {
  createGame, createMesh, Cube, Plane, Sphere, showErrorScreen,
  type CameraRig, type Entity, type Game, type GeometryData,
} from 'better-three-js';
import { moveCircle, circlesOverlap, type Box } from 'better-three-js/physics';
import { createAudio } from 'better-three-js/audio';
import { load, save } from 'better-three-js/save';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
const hintEl = document.getElementById('hint') as HTMLElement;
const hud = document.getElementById('hud') as HTMLElement;
const lodToggle = document.getElementById('lod-toggle') as HTMLButtonElement | null;
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab'));
const base = import.meta.env.BASE_URL;

let game!: Game;
let cleanup: (() => void)[] = [];
let activeToken = 0;

function resetScene(): void {
  for (const fn of cleanup) fn();
  cleanup = [];
  void game.renderer.configurePostProcessing({ enabled: false });
  game.world.clear();
  game.stats.hide();
  hud.textContent = '';
  if (lodToggle) {
    lodToggle.hidden = true;
    lodToggle.classList.remove('active');
    lodToggle.onclick = null;
  }
  game.background(0x0e1420);
  game.light({
    direction: [0.5, 1, 0.4],
    color: 0xffffff,
    intensity: 1.0,
    ambient: 0x3a465c,
    shadows: true,
    shadowExtent: 26,
  });
}

// Drag on the canvas to orbit a third-person camera around its target.
function orbit(rig: CameraRig): () => void {
  return game.onUpdate(() => {
    const look = game.input.look;
    if (look.x === 0 && look.y === 0) return;
    rig.yaw -= look.x * 0.0045;
    rig.pitch = Math.max(0.08, Math.min(1.25, rig.pitch + look.y * 0.0045));
  });
}

function checkerCanvas(size = 128, cells = 8): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const s = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#22304a' : '#f5c26b';
      ctx.fillRect(x * s, y * s, s, s);
    }
  }
  return c;
}

function demoCube(): void {
  const w = game.world;
  w.spawn(Plane, { at: [0, 0, 0], scale: [24, 1, 24], color: 0x2b3446 });
  const cube = w.spawn(Cube, { at: [0, 1.1, 0], scale: 1.6, color: 0xff8a3d });
  // A child cube: its transform is relative to its parent.
  w.spawn(Cube, { at: [0, 1.35, 0], scale: 0.3, color: 0x4cc9f0, parent: cube });
  cleanup.push(game.onUpdate((dt) => w.turn(cube, dt * 0.8)));
  const rig = game.cameras.thirdPerson([0, 1.1, 0], { distance: 6.5, height: 1.8, yaw: 0.6, pitch: 0.35 });
  cleanup.push(orbit(rig));
  game.stats.show();
}

function demoTextured(): void {
  const w = game.world;
  const tex = game.createTexture(checkerCanvas());
  w.spawn(Plane, { at: [0, 0, 0], scale: [14, 1, 14], texture: tex });
  const cube = w.spawn(Cube, { at: [0, 1.2, 0], scale: 1.8, texture: tex });
  const ball = w.spawn(Sphere, { at: [2.6, 0.7, 0.4], texture: tex, color: 0x9be7d0 });
  cleanup.push(game.onUpdate((dt) => {
    w.turn(cube, dt * 0.7);
    w.turn(ball, dt * 1.3, dt * 0.4);
  }));
  const rig = game.cameras.thirdPerson([0.6, 1.1, 0], { distance: 7, height: 2, yaw: 0.5, pitch: 0.35 });
  cleanup.push(orbit(rig));
  game.stats.show();
}

async function demoModel(): Promise<void> {
  const my = activeToken;
  const w = game.world;
  w.spawn(Plane, { at: [0, 0, 0], scale: [20, 1, 20], color: 0x2b3446 });
  const model = await game.loadModel(base + 'sample.gltf');
  if (my !== activeToken) return; // Another demo was opened while the model loaded.
  const gem = w.spawn(model, { at: [0, 1.7, 0], scale: 1.25 });
  cleanup.push(game.onUpdate((dt) => w.turn(gem, dt * 0.9)));
  const rig = game.cameras.thirdPerson([0, 1.7, 0], { distance: 5.5, height: 1.4, yaw: 0.5, pitch: 0.3 });
  cleanup.push(orbit(rig));
  game.stats.show();
}

function demoBench(): void {
  const w = game.world;
  game.light({ shadows: false });
  const N = 50000;
  const COLS = 250;
  const ROWS = 200;
  for (let i = 0; i < N; i++) {
    const cx = i % COLS;
    const cz = Math.floor(i / COLS);
    const fx = cx / (COLS - 1) - 0.5;
    const fz = cz / (ROWS - 1) - 0.5;
    const wave = Math.sin(fx * 14) * Math.cos(fz * 11);
    const y = 0.8 + Math.max(0, wave) * 6;
    const t = Math.min(1, y / 6.8);
    const color: [number, number, number] = [0.22 + 0.75 * t, 0.5 + 0.2 * (1 - t), 0.95 - 0.62 * t];
    w.spawn(Cube, { at: [fx * 130, y, fz * 104], scale: 0.85, color });
  }
  const rig = game.cameras.topDown([0, 3, 0], { height: 54, back: 48, fov: 55, yaw: 0.3 });
  cleanup.push(game.onUpdate((dt) => { rig.yaw += dt * 0.12; }));
  game.stats.show();
}

function demoVfx(): void {
  const w = game.world;
  w.spawn(Plane, { at: [0, 0, 0], scale: [28, 1, 28], color: 0x18202f });
  const pillar = w.spawn(Cube, { at: [0, 0.55, 0], scale: [1.7, 1.1, 1.7], color: 0x2c3a55 });
  w.spawn(Cube, { at: [0, 1.2, 0], scale: 0.55, color: 0x4cc9f0, parent: pillar });
  // Two GPU particle emitters: fire and rising embers.
  const fire = game.vfx({
    max: 14000, at: [0, 1.42, 0], spread: 0.35,
    velocity: [0, 3.4, 0], speed: 1.9,
    gravity: [0, -3.0, 0], drag: 0.9,
    life: [0.5, 1.2], size: [0.44, 0.06],
    color: [1, 0.62, 0.18, 1], colorEnd: [0.9, 0.1, 0, 0], intensity: 1.5, rate: 12000,
  });
  const embers = game.vfx({
    max: 5000, at: [0, 1.8, 0], spread: 0.9,
    velocity: [0, 2.2, 0], speed: 1.3,
    gravity: [0, 0.5, 0], drag: 0.3,
    life: [1.4, 3.0], size: [0.14, 0.02],
    color: [1, 0.8, 0.35, 1], colorEnd: [1, 0.3, 0.05, 0], intensity: 2.0, rate: 2000,
  });
  cleanup.push(() => {
    fire.dispose();
    embers.dispose();
  });
  const rig = game.cameras.thirdPerson([0, 1.7, 0], { distance: 9, height: 1.5, yaw: 0.6, pitch: 0.28 });
  cleanup.push(orbit(rig));
  cleanup.push(game.onUpdate((dt) => {
    w.turn(pillar, dt * 0.5);
    rig.yaw += dt * 0.14;
  }));
  game.stats.show();
}

async function demoPost(): Promise<void> {
  const my = activeToken;
  const w = game.world;
  game.light({ shadows: false });
  w.spawn(Plane, { at: [0, 0, 0], scale: [60, 1, 60], color: 0x1c2434 });
  const palette = [0xff7a2f, 0x4cc9f0, 0xffd166, 0xff4d6d, 0x8ef0c0];
  const shapes = [Cube, Sphere];
  let index = 0;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 4; col++) {
      const z = 2.5 - row * 3.4;
      const x = (col - 1.5) * 2.2;
      const y = 0.75 + ((row + col) % 2) * 0.45;
      w.spawn(shapes[index % 2], { at: [x, y, z], scale: 1.1, color: palette[(row + col) % palette.length] });
      index++;
    }
  }
  // A bright white orb at the focus plane gives bloom a strong source.
  w.spawn(Sphere, { at: [0, 2.3, -1.2], scale: 0.85, color: 0xffffff });
  const rig = game.cameras.thirdPerson([0, 1.4, 0], { distance: 9, height: 1.4, yaw: 0, pitch: 0.3 });
  await game.renderer.configurePostProcessing({
    enabled: true,
    toneMapping: 'none',
    exposure: 1.05,
    vignette: 0.25,
    chromaticAberration: 0.4,
    bloom: { threshold: 0.6, knee: 0.25, strength: 0.9, radius: 1.6, passes: 3 },
    depthOfField: { focusDistance: 9.5, focusRange: 5, maxBlur: 10 },
  });
  if (my !== activeToken) {
    void game.renderer.configurePostProcessing({ enabled: false });
    return;
  }
  cleanup.push(orbit(rig));
  game.stats.show();
}

// High-detail bumpy sphere for the Nanite demo: interleaved position, normal, uv.
function bumpySphere(radius: number, segments = 168, rings = 112): GeometryData {
  const verts = new Float32Array((segments + 1) * (rings + 1) * 8);
  const idx = new Uint32Array(segments * rings * 6);
  const posAt = (theta: number, phi: number): [number, number, number] => {
    const s = Math.sin(theta);
    const x = Math.cos(phi) * s;
    const y = Math.cos(theta);
    const z = Math.sin(phi) * s;
    const r = radius * (1 + 0.14 * Math.sin(7 * theta) * Math.sin(8 * phi) + 0.055 * Math.sin(15 * theta + 3 * phi));
    return [x * r, y * r, z * r];
  };
  const eps = 1e-3;
  let o = 0;
  for (let r = 0; r <= rings; r++) {
    const theta = (r / rings) * Math.PI;
    for (let s = 0; s <= segments; s++) {
      const phi = (s / segments) * Math.PI * 2;
      const p = posAt(theta, phi);
      const dt = posAt(theta + eps, phi);
      const db = posAt(theta - eps, phi);
      const dp = posAt(theta, phi + eps);
      const dm = posAt(theta, phi - eps);
      const ax = dt[0] - db[0], ay = dt[1] - db[1], az = dt[2] - db[2];
      const bx = dp[0] - dm[0], by = dp[1] - dm[1], bz = dp[2] - dm[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      if (nx * p[0] + ny * p[1] + nz * p[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      verts[o++] = p[0]; verts[o++] = p[1]; verts[o++] = p[2];
      verts[o++] = nx; verts[o++] = ny; verts[o++] = nz;
      verts[o++] = s / segments; verts[o++] = r / rings;
    }
  }
  let k = 0;
  const row = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * row + s;
      const b = a + row;
      idx[k++] = a; idx[k++] = b; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1;
    }
  }
  return { vertices: verts, indices: idx, radius: radius * 1.2 };
}

function demoNanite(): void {
  const w = game.world;
  w.spawn(Plane, { at: [0, 0, 0], scale: [24, 1, 24], color: 0x2b3446 });
  const mesh = createMesh('NaniteShell', bumpySphere(1.15));
  const shell = game.nanite(mesh, {
    at: [0, 1.45, 0], color: 0xff8a3d, clusterSize: 48, levels: 4, ratio: 0.5, errorThreshold: 3.5,
  });
  cleanup.push(() => shell.dispose());
  if (lodToggle) {
    lodToggle.hidden = false;
    lodToggle.textContent = 'LOD colors: off';
    lodToggle.onclick = () => {
      lodToggle.blur();
      const on = !shell.debugLod;
      shell.set({ debugLod: on });
      lodToggle.textContent = on ? 'LOD colors: on' : 'LOD colors: off';
      lodToggle.classList.toggle('active', on);
    };
  }
  hud.textContent = `${shell.triangles.toLocaleString()} triangles · ${shell.clusterCount} clusters · ${shell.lodCount} LODs · 1 draw`;
  const rig = game.cameras.thirdPerson([0, 1.45, 0], { distance: 6.5, height: 1.2, yaw: 0.65, pitch: 0.32 });
  cleanup.push(orbit(rig));
  let angle = 0;
  cleanup.push(game.onUpdate((dt) => {
    angle += dt * 0.45;
    shell.set({ rot: [0.18, angle, 0] });
    // Move in and out so the GPU LOD pick moves through all four levels.
    rig.distance = 17.5 + Math.sin(angle * 0.27) * 13.5;
  }));
  game.stats.show();
}

function demoGame(): void {
  const w = game.world;
  const audio = createAudio();
  cleanup.push(() => audio.close());
  let audioUnlocked = false;

  const boxes: Box[] = [];
  w.spawn(Plane, { at: [0, 0, 0], scale: [46, 1, 46], color: 0x223048 });
  const walls: [number, number, number, number, number][] = [
    [-7, -4, 2.4, 2.4, 0x5b6b8c],
    [6, 3, 2.6, 1.6, 0x5b6b8c],
    [0, 8, 3.4, 1.2, 0x5b6b8c],
    [-9, 7, 1.4, 3.2, 0x5b6b8c],
    [9, -7, 2.2, 2.2, 0x5b6b8c],
  ];
  for (const [x, z, hw, hd, color] of walls) {
    w.spawn(Cube, { at: [x, 1.0, z], scale: [hw * 2, 2, hd * 2], color });
    boxes.push({ x, z, halfW: hw, halfD: hd });
  }

  let px = 0;
  let pz = 0;
  const playerRadius = 0.65;
  const player = w.spawn(Sphere, { at: [px, 0.65, pz], scale: 1.3, color: 0x4cc9f0 });
  const gems: { id: Entity; x: number; z: number }[] = [];
  let score = 0;
  let best = load<number>('topdown-best', 0);
  const showScore = (): void => {
    hud.textContent = `Score ${score} · Best ${best}`;
  };
  showScore();

  const freeSpot = (): [number, number] | null => {
    for (let tries = 0; tries < 30; tries++) {
      const x = (Math.random() - 0.5) * 32;
      const z = (Math.random() - 0.5) * 32;
      if (Math.hypot(x - px, z - pz) < 5) continue;
      if (boxes.some((b) => Math.abs(x - b.x) < b.halfW + 1.2 && Math.abs(z - b.z) < b.halfD + 1.2)) continue;
      if (gems.some((g) => Math.hypot(x - g.x, z - g.z) < 3)) continue;
      return [x, z];
    }
    return null;
  };
  const addGem = (): void => {
    const p = freeSpot();
    if (!p) return;
    gems.push({ id: w.spawn(Cube, { at: [p[0], 0.7, p[1]], scale: 0.7, color: 0xffd166 }), x: p[0], z: p[1] });
  };
  while (gems.length < 5) {
    const before = gems.length;
    addGem();
    if (gems.length === before) break;
  }

  cleanup.push(game.onUpdate((dt) => {
    const mv = game.input.move;
    if (!audioUnlocked && (mv.x !== 0 || mv.y !== 0 || game.input.pointer.pressed || game.input.gamepad.a)) {
      audioUnlocked = true;
      audio.resume();
    }
    const len = Math.hypot(mv.x, mv.y);
    if (len > 0.01) {
      const speed = 8.5;
      const k = (Math.min(1, len) / len) * speed * dt;
      // The camera sits at +Z and looks towards -Z, so forward (W) moves to -Z (up on screen).
      const r = moveCircle(px, pz, mv.x * k, -mv.y * k, playerRadius, boxes);
      px = Math.max(-21.5, Math.min(21.5, r.x));
      pz = Math.max(-21.5, Math.min(21.5, r.z));
    }
    w.set(player, { at: [px, 0.65, pz] });
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      w.turn(g.id, dt * 2.2);
      if (circlesOverlap(px, pz, playerRadius + 0.25, g.x, g.z, 0.5)) {
        w.destroy(g.id);
        gems.splice(i, 1);
        score++;
        audio.tone(520 + Math.min(score, 20) * 28, 0.12, 'triangle', 0.22, 880 + Math.min(score, 20) * 30);
        if (score > best) {
          best = score;
          save('topdown-best', best);
        }
        showScore();
        addGem();
      }
    }
  }));
  game.cameras.topDown(player, { height: 17, back: 9, yaw: 0.0 });
  game.stats.show();
}

const demos: Record<string, { hint: string; run: () => void | Promise<void> }> = {
  cube: {
    hint: 'A parent cube and a child cube, with a directional shadow. Drag to look around.',
    run: demoCube,
  },
  textured: {
    hint: 'A checkerboard canvas texture on a plane, a cube and a sphere. Drag to look around.',
    run: demoTextured,
  },
  model: {
    hint: 'A .gltf model loaded and merged into one mesh. Drag to look around.',
    run: demoModel,
  },
  bench: {
    hint: '50,000 instanced cubes in ONE draw call. A compute shader culls off-screen cubes on the GPU. Shadows are off for this demo.',
    run: demoBench,
  },
  vfx: {
    hint: 'GPU particles: a fire emitter (14,000) and embers (5,000) simulated on the card, one draw call each. Drag to look around.',
    run: demoVfx,
  },
  post: {
    hint: 'Managed post-processing: bloom on the bright orb and depth of field focused on the middle row. Drag to look around.',
    run: demoPost,
  },
  nanite: {
    hint: 'Nanite-style virtual geometry: 37,632 triangles split into cluster LODs with seams and hard edges kept. A compute shader culls clusters and picks the LOD on the GPU by screen-space error, then one indirect draw paints them. The camera moves in and out: near is full detail, then yellow, orange and red as it moves away. Press "LOD colors" to tint each cluster by its chosen LOD. Drag to look around.',
    run: demoNanite,
  },
  game: {
    hint: 'Move with WASD, arrow keys, the left gamepad stick, or drag the left half of the screen on touch. Collect the gold cubes.',
    run: demoGame,
  },
};

let current = '';

function switchDemo(key: string): void {
  const demo = demos[key];
  if (!demo) return;
  current = key;
  activeToken++;
  for (const tab of tabs) tab.classList.toggle('active', tab.dataset.demo === key);
  hintEl.textContent = demo.hint;
  resetScene();
  void Promise.resolve(demo.run()).catch((err: unknown) => {
    hintEl.textContent = `Demo failed to load: ${(err as Error).message}`;
  });
}

async function main(): Promise<void> {
  try {
    // Uncapped: each frame starts when the GPU finishes the last one, so the
    // stats overlay shows real throughput instead of a fixed display refresh rate.
    game = await createGame({ canvas, background: 0x0e1420, uncapped: true });
    (window as unknown as { betterGame: Game }).betterGame = game;
    game.renderer.device.addEventListener('uncapturederror', (event) => {
      reportRuntimeError(event.error.message);
    });
    void game.renderer.device.lost.then((info) => {
      reportRuntimeError(`WebGPU device lost: ${info.message || info.reason}`);
    });
  } catch (err) {
    hintEl.textContent = 'WebGPU is not available in this browser.';
    showErrorScreen((err as Error).message, stage);
    return;
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      tab.blur(); // keep Space and Enter for the game, not for the tab button
      if (tab.dataset.demo && tab.dataset.demo !== current) switchDemo(tab.dataset.demo);
    });
  }
  game.start();
  const fromHash = location.hash.replace(/^#/, '');
  switchDemo(fromHash in demos ? fromHash : 'cube');
  // Hash links, the browser Back button and typed addresses switch demos too.
  window.addEventListener('hashchange', () => {
    const key = location.hash.replace(/^#/, '');
    if (key in demos && key !== current) switchDemo(key);
  });
}

// Start the renderer independently of the optional systems labs. A lab setup
// failure must never prevent the WebGPU playground from booting.
void main();

try {
  initFeatureLabs();
} catch (err) {
  console.error('Feature labs failed to initialize:', err);
  const labs = document.getElementById('feature-labs');
  if (labs) {
    const notice = document.createElement('p');
    notice.className = 'hint';
    notice.setAttribute('role', 'alert');
    notice.textContent = `Some feature labs could not start: ${err instanceof Error ? err.message : String(err)}`;
    labs.prepend(notice);
  }
}

// Surface asynchronous WebGPU validation/device errors in the page instead of
// leaving users with a silent black canvas and no diagnostic information.
let runtimeErrorEl: HTMLDivElement | null = null;
function reportRuntimeError(message: string): void {
  console.error(message);
  if (!runtimeErrorEl) {
    runtimeErrorEl = document.createElement('div');
    runtimeErrorEl.setAttribute('role', 'alert');
    runtimeErrorEl.style.cssText = [
      'position:absolute', 'inset:0', 'z-index:60', 'display:flex',
      'align-items:center', 'justify-content:center', 'padding:24px',
      'background:rgba(10,14,22,.96)', 'color:#fff',
      'font:14px/1.6 ui-monospace,monospace', 'white-space:pre-wrap',
      'overflow:auto',
    ].join(';');
    stage.append(runtimeErrorEl);
  }
  runtimeErrorEl.textContent = `Renderer error\n\n${message}`;
}

window.addEventListener('error', (event) => {
  if (event.error) reportRuntimeError(event.error.stack ?? event.error.message);
});
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  reportRuntimeError(reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
});

