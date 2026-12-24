// Same scene in both engines: 50,000 instanced cubes in a wave terrain,
// one rotating camera, shadows off. Pick the engine with ?engine=b3|three.
import * as THREE from 'three';
import { createGame, Cube } from 'better-three-js';

const N = 50000;
const COLS = 250;
const ROWS = 200;
const WARMUP_MS = 2000;
const MEASURE_SECONDS = 5;

interface BenchInfo {
  engine: 'b3' | 'three';
  adapter: string;
  setupMs?: number;
  fps?: number;
  frameMs?: number;
  frames?: number;
  seconds?: number;
  width: number;
  height: number;
  size?: [number, number];
  lost?: boolean;
  api?: 'WebGPU' | 'WebGL';
  cpuRenderMs?: number;
  gpuMs?: number;
  gpuCullMs?: number;
  gpuShadowMs?: number;
  gpuMainMs?: number;
  gpuTimingSupported?: boolean;
  gpuSamples?: number;
  drawCalls?: number;
  batches?: number;
  instances?: number;
  triangles?: number;
}
declare global {
  interface Window {
    bench?: BenchInfo;
    benchDone?: boolean;
    __benchState?: () => Partial<BenchInfo> & { size: [number, number]; lost: boolean };
  }
}

function point(i: number): { x: number; y: number; z: number; r: number; g: number; b: number } {
  const fx = (i % COLS) / (COLS - 1) - 0.5;
  const fz = Math.floor(i / COLS) / (ROWS - 1) - 0.5;
  const wave = Math.sin(fx * 14) * Math.cos(fz * 11);
  const y = 0.8 + Math.max(0, wave) * 6;
  const t = Math.min(1, y / 6.8);
  return {
    x: fx * 130,
    y,
    z: fz * 104,
    r: 0.22 + 0.75 * t,
    g: 0.5 + 0.2 * (1 - t),
    b: 0.95 - 0.62 * t,
  };
}

async function runB3(): Promise<() => void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const game = await createGame({ canvas, background: 0x0e1420 });
  game.light({ direction: [0.5, 1, 0.4], color: 0xffffff, intensity: 1.0, ambient: 0x3a465c, shadows: false });
  const w = game.world;
  for (let i = 0; i < N; i++) {
    const p = point(i);
    w.spawn(Cube, { at: [p.x, p.y, p.z], scale: 0.85, color: [p.r, p.g, p.b] });
  }
  const rig = game.cameras.topDown([0, 3, 0], { height: 54, back: 48, fov: 55, yaw: 0.3 });
  game.onUpdate((dt) => { rig.yaw += dt * 0.12; });
  game.start();
  let deviceLost = false;
  void game.renderer.device.lost.then(() => { deviceLost = true; });
  window.__benchState = () => ({
    size: [canvas.width, canvas.height], lost: deviceLost, api: 'WebGPU',
    cpuRenderMs: game.renderer.cpuMs,
    gpuMs: game.renderer.gpuMs,
    gpuCullMs: game.renderer.gpuCullMs,
    gpuShadowMs: game.renderer.gpuShadowMs,
    gpuMainMs: game.renderer.gpuMainMs,
    gpuTimingSupported: game.renderer.gpuTimingSupported,
    gpuSamples: game.renderer.gpuSampleCount,
    drawCalls: game.renderer.drawCalls,
    batches: game.renderer.activeBatchCount,
    instances: game.renderer.submittedInstances,
  });
  let adapter = 'unknown';
  try {
    const a = await navigator.gpu.requestAdapter();
    const info = a?.info;
    if (info) adapter = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ');
  } catch { /* keep "unknown" */ }
  window.bench = { engine: 'b3', adapter, api: 'WebGPU', width: innerWidth, height: innerHeight };
  return () => game.dispose();
}

function runThree(): () => void {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x0e1420, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 600);
  scene.add(new THREE.AmbientLight(0x3a465c, 1));
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(0.5 * 60, 60, 0.4 * 60);
  scene.add(sun);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(0.85, 0.85, 0.85);
  const color = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const p = point(i);
    pos.set(p.x, p.y, p.z);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    color.setRGB(p.r, p.g, p.b);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);

  let yaw = 0.3;
  let last = performance.now();
  let stop = false;
  let lastCpuRenderMs = 0;
  const loop = (now: number): void => {
    if (stop) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    yaw += dt * 0.12;
    camera.position.set(Math.sin(yaw) * 48, 57, Math.cos(yaw) * 48);
    camera.lookAt(0, 3, 0);
    const cpuStart = performance.now();
    renderer.render(scene, camera);
    lastCpuRenderMs = performance.now() - cpuStart;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const onResize = (): void => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  let adapter = 'webgl';
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    const ctx = renderer.getContext();
    gl = ctx;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    if (ext) adapter = String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch { /* keep "webgl" */ }
  const getGl = () => gl;
  window.__benchState = () => ({
    size: [canvas.width, canvas.height],
    lost: getGl() ? getGl()!.isContextLost() : true,
    api: 'WebGL',
    cpuRenderMs: lastCpuRenderMs,
    gpuTimingSupported: false,
    drawCalls: renderer.info.render.calls,
    batches: 1,
    instances: N,
    triangles: renderer.info.render.triangles,
  });

  window.bench = { engine: 'three', adapter, api: 'WebGL', width: innerWidth, height: innerHeight };
  return () => {
    stop = true;
    window.removeEventListener('resize', onResize);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  };
}

async function measure(setupMs: number): Promise<void> {
  await new Promise((r) => setTimeout(r, WARMUP_MS));
  const t0 = performance.now();
  let frames = 0;
  let cpuSum = 0;
  let cpuSamples = 0;
  let gpuSum = 0;
  let gpuCullSum = 0;
  let gpuShadowSum = 0;
  let gpuMainSum = 0;
  let gpuSamples = 0;
  let lastGpuSample = -1;
  let lastState: ReturnType<NonNullable<typeof window.__benchState>> | null = null;
  await new Promise<void>((resolve) => {
    const tick = (): void => {
      frames++;
      const state = window.__benchState?.();
      if (state) {
        lastState = state;
        if (typeof state.cpuRenderMs === 'number') {
          cpuSum += state.cpuRenderMs;
          cpuSamples++;
        }
        if (state.gpuTimingSupported && typeof state.gpuSamples === 'number' && state.gpuSamples > 0
          && state.gpuSamples !== lastGpuSample && typeof state.gpuMs === 'number') {
          lastGpuSample = state.gpuSamples;
          gpuSum += state.gpuMs;
          gpuCullSum += state.gpuCullMs ?? 0;
          gpuShadowSum += state.gpuShadowMs ?? 0;
          gpuMainSum += state.gpuMainMs ?? 0;
          gpuSamples++;
        }
      }
      if (performance.now() - t0 >= MEASURE_SECONDS * 1000) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const elapsed = (performance.now() - t0) / 1000;
  window.bench = {
    ...window.bench!,
    ...(lastState ?? {}),
    setupMs,
    fps: frames / elapsed,
    frameMs: (elapsed * 1000) / frames,
    frames,
    seconds: elapsed,
    cpuRenderMs: cpuSamples ? cpuSum / cpuSamples : undefined,
    gpuMs: gpuSamples ? gpuSum / gpuSamples : undefined,
    gpuCullMs: gpuSamples ? gpuCullSum / gpuSamples : undefined,
    gpuShadowMs: gpuSamples ? gpuShadowSum / gpuSamples : undefined,
    gpuMainMs: gpuSamples ? gpuMainSum / gpuSamples : undefined,
    gpuSamples,
  };
  window.benchDone = true;
}

async function main(): Promise<void> {
  const engine = new URLSearchParams(location.search).get('engine') === 'three' ? 'three' : 'b3';
  const t0 = performance.now();
  const cleanup = engine === 'three' ? runThree() : await runB3();
  window.addEventListener('pagehide', () => cleanup());
  await measure(performance.now() - t0);
}

void main();
