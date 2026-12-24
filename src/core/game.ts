// The game object: starts WebGPU, owns the world, cameras, input, loop and stats.

import { initGPU, type GPU } from '../gpu/device';
import { Renderer, type LightOptions } from '../render/renderer';
import { World } from './world';
import { Cameras } from './cameras';
import { Input } from './input';
import { Stats } from './stats';
import { Loop } from './loop';
import { toRgba } from './color';
import { loadGLTF, toModel } from '../gltf';
import type { Vfx, VfxOptions } from '../render/vfx';
import type { Nanite, NaniteOptions } from '../render/nanite';
import type { MeshDef } from '../meshes';
import type { Color, Model, Texture } from '../types';

export interface GameOptions {
  /** A canvas element, a CSS selector, or leave out to make a full-window canvas. */
  canvas?: HTMLCanvasElement | string;
  /** Fixed logic step in seconds. Default: 1/60. */
  fixedStep?: number;
  /** Max pixels per CSS pixel. Default: min(devicePixelRatio, 2). */
  pixelRatio?: number;
  background?: Color;
  fov?: number;
  /** Run without display vsync. A new frame starts when the GPU finishes the last one. */
  uncapped?: boolean;
}

export type UpdateFn = (dt: number, time: number) => void;

export class Game {
  readonly canvas: HTMLCanvasElement;
  readonly world: World;
  readonly renderer: Renderer;
  readonly cameras: Cameras;
  readonly input: Input;
  readonly stats: Stats;

  private readonly loop: Loop;
  private readonly updates: UpdateFn[] = [];
  private readonly pixelRatio: number;
  private readonly ownsCanvas: boolean;
  private readonly modelCache = new Map<string, Promise<Model>>();
  private clear: [number, number, number, number] = [0.05, 0.065, 0.09, 1];
  private time = 0;
  private lastGpuSampleCount = 0;
  private disposed = false;
  // Canvas sizing state (see resize()).
  private cssW = 0;
  private cssH = 0;
  private lastAttrW = 0;
  private lastAttrH = 0;
  private cssLocked = false;

  constructor(gpu: GPU, canvas: HTMLCanvasElement, options: GameOptions = {}, ownsCanvas = false) {
    this.canvas = canvas;
    this.ownsCanvas = ownsCanvas;
    this.renderer = new Renderer(gpu);
    this.world = new World(this.renderer);
    this.cameras = new Cameras(this.world);
    if (options.fov !== undefined) this.cameras.rig.fov = options.fov;
    if (options.background !== undefined) this.background(options.background);
    this.input = new Input(canvas);
    this.stats = new Stats();
    this.pixelRatio = options.pixelRatio ?? Math.min(globalThis.devicePixelRatio || 1, 2);
    this.loop = new Loop(
      (dt) => this.update(dt),
      (dt) => this.frame(dt),
      options.fixedStep ?? 1 / 60,
      {
        uncapped: options.uncapped ?? false,
        wait: () => this.renderer.device.queue.onSubmittedWorkDone(),
      },
    );
  }

  get isRunning(): boolean {
    return this.loop.isRunning;
  }

  /** Add a game logic function. It runs at the fixed step. Returns a function that removes it. */
  onUpdate(fn: UpdateFn): () => void {
    this.updates.push(fn);
    return () => {
      const i = this.updates.indexOf(fn);
      if (i >= 0) this.updates.splice(i, 1);
    };
  }

  background(color: Color): void {
    this.clear = toRgba(color);
  }

  light(opts: LightOptions): void {
    this.renderer.setLight(opts);
  }

  createTexture(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Texture {
    return this.renderer.createTexture(source);
  }

  loadTexture(url: string): Promise<Texture> {
    return this.renderer.loadTexture(url);
  }

  /** Add a GPU particle emitter (VFX). Simulated in a compute shader, one draw call. */
  vfx(options: VfxOptions = {}): Vfx {
    return this.renderer.createVfx(options);
  }

  /** Add a Nanite-style virtualized mesh: GPU cluster culling, LOD selection and one draw call. */
  nanite(mesh: MeshDef, options: NaniteOptions = {}): Nanite {
    return this.renderer.createNanite(mesh, options);
  }

  /** Load a .gltf or .glb model. The result can be passed to world.spawn(). */
  loadModel(url: string): Promise<Model> {
    let cached = this.modelCache.get(url);
    if (!cached) {
      cached = loadGLTF(url).then((raw) =>
        toModel(raw, `gltf:${url}`, (bitmap) => this.renderer.createTexture(bitmap)),
      );
      this.modelCache.set(url, cached);
    }
    return cached;
  }

  start(): void {
    this.loop.start();
  }

  stop(): void {
    this.loop.stop();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loop.dispose();
    this.input.dispose();
    this.stats.dispose();
    this.renderer.destroy();
    this.renderer.device.destroy();
    if (this.ownsCanvas) this.canvas.remove();
  }

  private update(dt: number): void {
    this.time += dt;
    this.input.update(dt);
    for (const fn of [...this.updates]) fn(dt, this.time);
    this.input.endStep();
  }

  private frame(dt: number): void {
    this.resize();
    this.world.sync();
    const rig = this.cameras.update();
    this.renderer.writeCamera(rig.eye, rig.focus, (rig.fov * Math.PI) / 180, rig.near, rig.far);
    this.renderer.render(this.clear, dt);
    let particles = 0;
    for (const v of this.renderer.vfxList) particles += v.live;
    const gpuSampleFresh = this.renderer.gpuSampleCount !== this.lastGpuSampleCount;
    if (gpuSampleFresh) this.lastGpuSampleCount = this.renderer.gpuSampleCount;
    this.stats.tick(
      dt, this.world.count, this.renderer.drawCalls, particles,
      gpuSampleFresh ? this.renderer.gpuMs : 0,
      this.renderer.cpuMs,
      gpuSampleFresh ? this.renderer.gpuCullMs : 0,
      gpuSampleFresh ? this.renderer.gpuShadowMs : 0,
      gpuSampleFresh ? this.renderer.gpuMainMs : 0,
      this.renderer.activeBatchCount, this.renderer.submittedInstances,
    );
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    let cssW = rect.width;
    let cssH = rect.height;
    // A canvas with no CSS size takes its layout size from the width/height attributes.
    // Changing those attributes then changes the layout again, and the canvas grows
    // every frame. If that happens, lock the CSS size to the size the author gave.
    if (!this.cssLocked && this.lastAttrW > 0 && this.cssW > 0 &&
        Math.abs(cssW - this.lastAttrW) < 1 && Math.abs(cssH - this.lastAttrH) < 1 &&
        (Math.abs(cssW - this.cssW) >= 1 || Math.abs(cssH - this.cssH) >= 1)) {
      this.cssLocked = true;
      this.canvas.style.width = `${this.cssW}px`;
      this.canvas.style.height = `${this.cssH}px`;
      cssW = this.cssW;
      cssH = this.cssH;
    }
    if (cssW > 0 && cssH > 0) {
      this.cssW = cssW;
      this.cssH = cssH;
    }
    const dpr = this.pixelRatio;
    const w = Math.max(1, Math.round((cssW || this.canvas.width || 640) * dpr));
    const h = Math.max(1, Math.round((cssH || this.canvas.height || 360) * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.lastAttrW = w;
    this.lastAttrH = h;
    this.renderer.resize(w, h);
  }
}

/** Start a game. Makes a full-window canvas if you do not pass one. */
export async function createGame(options: GameOptions = {}): Promise<Game> {
  let canvas: HTMLCanvasElement;
  let ownsCanvas = false;
  if (options.canvas instanceof HTMLCanvasElement) {
    canvas = options.canvas;
  } else if (typeof options.canvas === 'string') {
    const el = document.querySelector(options.canvas);
    if (!(el instanceof HTMLCanvasElement)) throw new Error(`Canvas not found: ${options.canvas}`);
    canvas = el;
  } else {
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;';
    document.body.appendChild(canvas);
    ownsCanvas = true;
  }
  const gpu = await initGPU(canvas);
  return new Game(gpu, canvas, options, ownsCanvas);
}
