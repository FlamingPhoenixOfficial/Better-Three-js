import type { Vec3 } from '../core/math';
import type { Color, Texture } from '../types';
export type VfxBlend = 'add' | 'alpha';
export type VfxShape = 'sphere' | 'box' | 'cone';
export interface VfxOptions {
    /** Max particles in this emitter's buffer. Default 10000. */
    max?: number;
    /** Spawn origin. Default [0, 0, 0]. */
    at?: Vec3;
    /** Radius of the sphere particles spawn inside. Default 0. */
    spread?: number;
    /** Base velocity in units/s. Default [0, 0, 0]. */
    velocity?: Vec3;
    /** Random speed added in a random direction, in units/s. Default 0. */
    speed?: number;
    /** Acceleration in units/s^2. Default [0, 0, 0]. */
    gravity?: Vec3;
    /** Velocity decay per second. 0 = none. Default 0. */
    drag?: number;
    /** Lifetime in seconds: one value or [min, max]. Default [0.5, 1.2]. */
    life?: number | [number, number];
    /** World size: one value or [start, end]. Default [0.3, 0]. */
    size?: number | [number, number];
    /** Start color. Default 0xffffff. */
    color?: Color;
    /** End color. Default transparent black. */
    colorEnd?: Color;
    /**
     * Sprite texture. RGB tints the particle and alpha cuts its shape.
     * Default: a soft round glow. Use a texture with a transparent background.
     */
    texture?: Texture;
    /** Particles per second. Default: fills all slots over one average lifetime. */
    rate?: number;
    /** 'add' (light, default) or 'alpha' (smoke, dust, fog). */
    blend?: VfxBlend;
    /** Brightness multiplier. Default 1. */
    intensity?: number;
    /** Emit while true. Existing particles still move and fade. Default true. */
    active?: boolean;
    /**
     * Sort particles back to front by depth before drawing. Use with blend: 'alpha'
     * so overlapping puffs blend in the right order. Costs extra GPU time.
     * Set at creation. Default false.
     */
    sort?: boolean;
    /** Spawn volume: sphere (default), box, or upward-facing cone. */
    shape?: VfxShape;
    /** Cone half-angle in radians. Default π/6; used with shape: 'cone'. */
    coneAngle?: number;
    /** Random initial billboard rotation in radians. Default [0, 2π]. */
    rotation?: number | [number, number];
    /** Angular velocity in radians/second. Default 0. */
    spin?: number;
    /** Procedural force-field strength in units/s². Default 0 (disabled). */
    turbulence?: number;
    /** Seconds simulated before the first frame. Default 0. */
    prewarm?: number;
}
/** What a Vfx needs from the renderer. Use game.vfx() instead of building this by hand. */
export interface VfxHost {
    readonly device: GPUDevice;
    readonly simLayout: GPUBindGroupLayout;
    readonly emitterLayout: GPUBindGroupLayout;
    readonly cameraBind: GPUBindGroup;
    readonly cameraBuffer: GPUBuffer;
    readonly glowTexture: Texture;
    readonly vfxSampler: GPUSampler;
    readonly simPipeline: GPUComputePipeline;
    readonly pipelines: Record<VfxBlend, GPURenderPipeline>;
    readonly sortLayout: GPUBindGroupLayout;
    readonly sortClearPipeline: GPUComputePipeline;
    readonly sortRangePipeline: GPUComputePipeline;
    readonly sortCountPipeline: GPUComputePipeline;
    readonly sortScanPipeline: GPUComputePipeline;
    readonly sortScatterPipeline: GPUComputePipeline;
    readonly sortGatherPipeline: GPUComputePipeline;
    readonly remove: (vfx: Vfx) => void;
}
export declare class Vfx {
    private readonly host;
    /** Particle capacity of this emitter. */
    readonly max: number;
    /** Live particles on the GPU. Updates a few frames after they change. */
    live: number;
    blend: VfxBlend;
    /** When true, the emitter spawns new particles at `rate`. */
    active: boolean;
    /** Particles per second. */
    rate: number;
    intensity: number;
    /** Sprite texture. Defaults to the soft glow texture. */
    texture: Texture;
    /** True when particles are depth-sorted before drawing. Set at creation. */
    readonly sort: boolean;
    private at;
    private spread;
    private velocity;
    private speed;
    private gravity;
    private drag;
    private lifeMin;
    private lifeMax;
    private sizeStart;
    private sizeEnd;
    private rotationMin;
    private rotationMax;
    private spin;
    private turbulence;
    private shape;
    private coneAngle;
    private colorA;
    private colorB;
    private autoRate;
    private pending;
    private time;
    private frame;
    private disposed;
    private readonly device;
    private readonly particlesBuffer;
    private readonly visibleBuffer;
    private readonly argsBuffer;
    private readonly counterBuffer;
    private readonly uniformBuffer;
    private readonly readBuffer;
    private readonly uniformData;
    private readonly uF32;
    private readonly uU32;
    private readonly simBind;
    private drawBind;
    private readonly sortBuffer;
    private readonly bucketsBuffer;
    private readonly rangeBuffer;
    private readonly sortBind;
    private copying;
    private readBusy;
    constructor(host: VfxHost, options?: VfxOptions);
    /** Change emitter settings. `max` cannot change after creation. */
    set(options: VfxOptions): this;
    /** Spawn up to `count` particles at once (default: the full capacity). */
    burst(count?: number): this;
    /** Kill every particle and drop the pending spawn budget. */
    clear(): this;
    /** Run the simulation ahead of time so the emitter starts full. */
    prewarm(seconds: number): this;
    /** Free GPU buffers and remove the emitter from the renderer. */
    dispose(): void;
    /** Encode the compute pass for this frame. Called by the renderer. */
    simulate(enc: GPUCommandEncoder, dt: number, readback?: boolean): void;
    /** Start the async readback of the live particle count. Called after submit. */
    afterSubmit(): void;
    /** Draw the live particles with one indirect call. Called inside the main render pass. */
    draw(pass: GPURenderPassEncoder): boolean;
    private createDrawBind;
    private apply;
}
