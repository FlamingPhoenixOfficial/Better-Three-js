import { type GPU } from '../gpu/device';
import { Renderer, type LightOptions } from '../render/renderer';
import { World } from './world';
import { Cameras } from './cameras';
import { Input } from './input';
import { Stats } from './stats';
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
export declare class Game {
    readonly canvas: HTMLCanvasElement;
    readonly world: World;
    readonly renderer: Renderer;
    readonly cameras: Cameras;
    readonly input: Input;
    readonly stats: Stats;
    private readonly loop;
    private readonly updates;
    private readonly pixelRatio;
    private readonly ownsCanvas;
    private readonly modelCache;
    private clear;
    private time;
    private lastGpuSampleCount;
    private disposed;
    private cssW;
    private cssH;
    private lastAttrW;
    private lastAttrH;
    private cssLocked;
    constructor(gpu: GPU, canvas: HTMLCanvasElement, options?: GameOptions, ownsCanvas?: boolean);
    get isRunning(): boolean;
    /** Add a game logic function. It runs at the fixed step. Returns a function that removes it. */
    onUpdate(fn: UpdateFn): () => void;
    background(color: Color): void;
    light(opts: LightOptions): void;
    createTexture(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Texture;
    loadTexture(url: string): Promise<Texture>;
    /** Add a GPU particle emitter (VFX). Simulated in a compute shader, one draw call. */
    vfx(options?: VfxOptions): Vfx;
    /** Add a Nanite-style virtualized mesh: GPU cluster culling, LOD selection and one draw call. */
    nanite(mesh: MeshDef, options?: NaniteOptions): Nanite;
    /** Load a .gltf or .glb model. The result can be passed to world.spawn(). */
    loadModel(url: string): Promise<Model>;
    start(): void;
    stop(): void;
    dispose(): void;
    private update;
    private frame;
    private resize;
}
/** Start a game. Makes a full-window canvas if you do not pass one. */
export declare function createGame(options?: GameOptions): Promise<Game>;
