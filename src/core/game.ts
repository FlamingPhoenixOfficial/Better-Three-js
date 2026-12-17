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
  private readonly modelCache = new Map<string, Promise<Model>>();
  private clear: [number, number, number, number] = [0.05, 0.065, 0.09, 1];
  private time = 0;
  private disposed = false;

  constructor(gpu: GPU, canvas: HTMLCanvasElement, options: GameOptions = {}) {
    this.canvas = canvas;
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
    this.loop.stop();
    this.input.dispose();
    this.stats.dispose();
    this.renderer.destroy();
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
    this.renderer.render(this.clear);
    this.stats.tick(dt, this.world.count, this.renderer.drawCalls);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.pixelRatio;
    const w = Math.max(1, Math.round((rect.width || this.canvas.width || 640) * dpr));
    const h = Math.max(1, Math.round((rect.height || this.canvas.height || 360) * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.renderer.resize(w, h);
  }
}

/** Start a game. Makes a full-window canvas if you do not pass one. */
export async function createGame(options: GameOptions = {}): Promise<Game> {
  let canvas: HTMLCanvasElement;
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
  }
  const gpu = await initGPU(canvas);
  return new Game(gpu, canvas, options);
}
