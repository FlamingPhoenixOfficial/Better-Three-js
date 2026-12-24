// GPU-driven particle emitters (VFX).
// A compute shader simulates every particle and builds a visible list, then one
// indirect draw call paints soft billboard sprites (additive or alpha blend).

import { toRgba } from '../core/color';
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

const PARTICLE_FLOATS = 12;
const PARTICLE_BYTES = PARTICLE_FLOATS * 4;
const UNIFORM_BYTES = 160;
const WORKGROUP = 64;
const SORT_BUCKETS = 2048;
const SORT_WORKGROUP = 256;
const ZERO_U32 = new Uint32Array(1);
const ARGS_RESET = new Uint32Array([6, 0, 0, 0]);

export class Vfx {
  /** Particle capacity of this emitter. */
  readonly max: number;
  /** Live particles on the GPU. Updates a few frames after they change. */
  live = 0;
  blend: VfxBlend = 'add';
  /** When true, the emitter spawns new particles at `rate`. */
  active = true;
  /** Particles per second. */
  rate = 0;
  intensity = 1;
  /** Sprite texture. Defaults to the soft glow texture. */
  texture: Texture;
  /** True when particles are depth-sorted before drawing. Set at creation. */
  readonly sort: boolean;

  private at: Vec3 = [0, 0, 0];
  private spread = 0;
  private velocity: Vec3 = [0, 0, 0];
  private speed = 0;
  private gravity: Vec3 = [0, 0, 0];
  private drag = 0;
  private lifeMin = 0.5;
  private lifeMax = 1.2;
  private sizeStart = 0.3;
  private sizeEnd = 0;
  private rotationMin = 0;
  private rotationMax = Math.PI * 2;
  private spin = 0;
  private turbulence = 0;
  private shape: VfxShape = 'sphere';
  private coneAngle = Math.PI / 6;
  private colorA: [number, number, number, number] = [1, 1, 1, 1];
  private colorB: [number, number, number, number] = [0, 0, 0, 0];
  private autoRate = true;
  private pending = 0;
  private time = 0;
  private frame = 0;
  private disposed = false;

  private readonly device: GPUDevice;
  private readonly particlesBuffer: GPUBuffer;
  private readonly visibleBuffer: GPUBuffer;
  private readonly argsBuffer: GPUBuffer;
  private readonly counterBuffer: GPUBuffer;
  private readonly uniformBuffer: GPUBuffer;
  private readonly readBuffer: GPUBuffer;
  private readonly uniformData = new ArrayBuffer(UNIFORM_BYTES);
  private readonly uF32 = new Float32Array(this.uniformData);
  private readonly uU32 = new Uint32Array(this.uniformData);
  private readonly simBind: GPUBindGroup;
  private drawBind: GPUBindGroup;
  private readonly sortBuffer: GPUBuffer | null;
  private readonly bucketsBuffer: GPUBuffer | null;
  private readonly rangeBuffer: GPUBuffer | null;
  private readonly sortBind: GPUBindGroup | null;
  private copying = false;
  private readBusy = false;

  constructor(private readonly host: VfxHost, options: VfxOptions = {}) {
    const device = host.device;
    this.device = device;
    this.texture = options.texture ?? host.glowTexture;
    const sort = !!options.sort;
    this.sort = sort;
    const maxByBinding = Math.floor(device.limits.maxStorageBufferBindingSize / PARTICLE_BYTES);
    const maxByDispatch = device.limits.maxComputeWorkgroupsPerDimension * WORKGROUP;
    const wanted = Math.floor(options.max ?? 10000);
    this.max = Math.max(1, Math.min(
      Number.isFinite(wanted) ? wanted : 10000, maxByBinding, maxByDispatch,
    ));

    this.particlesBuffer = device.createBuffer({
      size: this.max * PARTICLE_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.visibleBuffer = device.createBuffer({
      size: this.max * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.argsBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT |
        GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.counterBuffer = device.createBuffer({
      size: 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.uniformBuffer = device.createBuffer({
      size: UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.readBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    this.simBind = device.createBindGroup({
      layout: host.simLayout,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer: this.particlesBuffer } },
        { binding: 2, resource: { buffer: this.counterBuffer } },
        { binding: 3, resource: { buffer: this.argsBuffer } },
        { binding: 4, resource: { buffer: this.visibleBuffer } },
      ],
    });
    this.drawBind = this.createDrawBind();
    device.queue.writeBuffer(this.argsBuffer, 0, ARGS_RESET);

    // Optional depth sort: sorted indices, 2048 bucket counters and a min/max range.
    let sortBuf: GPUBuffer | null = null;
    let bucketsBuf: GPUBuffer | null = null;
    let rangeBuf: GPUBuffer | null = null;
    let sortBindGroup: GPUBindGroup | null = null;
    if (sort) {
      sortBuf = device.createBuffer({
        size: this.max * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
      bucketsBuf = device.createBuffer({
        size: SORT_BUCKETS * 4,
        usage: GPUBufferUsage.STORAGE,
      });
      rangeBuf = device.createBuffer({ size: 8, usage: GPUBufferUsage.STORAGE });
      sortBindGroup = device.createBindGroup({
        layout: host.sortLayout,
        entries: [
          { binding: 0, resource: { buffer: host.cameraBuffer } },
          { binding: 1, resource: { buffer: this.uniformBuffer } },
          { binding: 2, resource: { buffer: this.particlesBuffer } },
          { binding: 3, resource: { buffer: this.visibleBuffer } },
          { binding: 4, resource: { buffer: this.argsBuffer } },
          { binding: 5, resource: { buffer: sortBuf } },
          { binding: 6, resource: { buffer: bucketsBuf } },
          { binding: 7, resource: { buffer: rangeBuf } },
        ],
      });
    }
    this.sortBuffer = sortBuf;
    this.bucketsBuffer = bucketsBuf;
    this.rangeBuffer = rangeBuf;
    this.sortBind = sortBindGroup;

    this.apply(options);
    if (options.prewarm && options.prewarm > 0) this.prewarm(options.prewarm);
  }

  /** Change emitter settings. `max` cannot change after creation. */
  set(options: VfxOptions): this {
    if (this.disposed) return this;
    this.apply(options);
    return this;
  }

  /** Spawn up to `count` particles at once (default: the full capacity). */
  burst(count = this.max): this {
    if (this.disposed) return this;
    this.pending = Math.min(this.max, this.pending + Math.max(0, count));
    return this;
  }

  /** Kill every particle and drop the pending spawn budget. */
  clear(): this {
    if (this.disposed) return this;
    const encoder = this.device.createCommandEncoder({ label: 'vfx-clear' });
    encoder.clearBuffer(this.particlesBuffer);
    this.device.queue.submit([encoder.finish()]);
    this.pending = 0;
    this.live = 0;
    return this;
  }

  /** Run the simulation ahead of time so the emitter starts full. */
  prewarm(seconds: number): this {
    if (this.disposed || seconds <= 0) return this;
    const steps = Math.min(240, Math.max(1, Math.round(seconds * 60)));
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      const enc = this.device.createCommandEncoder();
      this.simulate(enc, dt, false);
      this.device.queue.submit([enc.finish()]);
    }
    return this;
  }

  /** Free GPU buffers and remove the emitter from the renderer. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.host.remove(this);
    this.particlesBuffer.destroy();
    this.visibleBuffer.destroy();
    this.argsBuffer.destroy();
    this.counterBuffer.destroy();
    this.uniformBuffer.destroy();
    this.readBuffer.destroy();
    this.sortBuffer?.destroy();
    this.bucketsBuffer?.destroy();
    this.rangeBuffer?.destroy();
  }

  /** Encode the compute pass for this frame. Called by the renderer. */
  simulate(enc: GPUCommandEncoder, dt: number, readback = true): void {
    if (this.disposed) return;
    if (this.active) this.pending += this.rate * dt;
    let budget = 0;
    if (this.pending >= 1) {
      budget = Math.min(this.max, Math.floor(this.pending));
      this.pending = Math.max(0, this.pending - budget);
    }
    this.frame = (this.frame + 1) >>> 0;
    this.time += dt;

    const f = this.uF32;
    f[0] = this.at[0]; f[1] = this.at[1]; f[2] = this.at[2]; f[3] = this.spread;
    f[4] = this.velocity[0]; f[5] = this.velocity[1]; f[6] = this.velocity[2]; f[7] = this.speed;
    f[8] = this.gravity[0]; f[9] = this.gravity[1]; f[10] = this.gravity[2]; f[11] = this.drag;
    f[12] = this.lifeMin; f[13] = this.lifeMax; f[14] = this.sizeStart; f[15] = this.sizeEnd;
    f[16] = this.colorA[0]; f[17] = this.colorA[1]; f[18] = this.colorA[2]; f[19] = this.colorA[3];
    f[20] = this.colorB[0]; f[21] = this.colorB[1]; f[22] = this.colorB[2]; f[23] = this.colorB[3];
    f[24] = dt; f[25] = this.intensity; f[26] = this.time; f[27] = 0;
    const u = this.uU32;
    u[28] = budget; u[29] = this.max; u[30] = this.frame; u[31] = 0;
    f[32] = this.spin; f[33] = this.turbulence;
    f[34] = this.rotationMin; f[35] = this.rotationMax;
    f[36] = this.shape === 'box' ? 1 : this.shape === 'cone' ? 2 : 0;
    f[37] = this.coneAngle;

    const queue = this.device.queue;
    queue.writeBuffer(this.uniformBuffer, 0, this.uniformData);
    queue.writeBuffer(this.counterBuffer, 0, ZERO_U32);
    queue.writeBuffer(this.argsBuffer, 0, ARGS_RESET);

    const pass = enc.beginComputePass();
    pass.setPipeline(this.host.simPipeline);
    pass.setBindGroup(0, this.simBind);
    pass.dispatchWorkgroups(Math.ceil(this.max / WORKGROUP));
    if (this.sortBind) {
      const host = this.host;
      const liveGroups = Math.ceil(this.max / SORT_WORKGROUP);
      pass.setBindGroup(0, this.sortBind);
      pass.setPipeline(host.sortClearPipeline);
      pass.dispatchWorkgroups(Math.ceil(SORT_BUCKETS / SORT_WORKGROUP));
      pass.setPipeline(host.sortRangePipeline);
      pass.dispatchWorkgroups(liveGroups);
      pass.setPipeline(host.sortCountPipeline);
      pass.dispatchWorkgroups(liveGroups);
      pass.setPipeline(host.sortScanPipeline);
      pass.dispatchWorkgroups(1);
      pass.setPipeline(host.sortScatterPipeline);
      pass.dispatchWorkgroups(liveGroups);
      pass.setPipeline(host.sortGatherPipeline);
      pass.dispatchWorkgroups(liveGroups);
    }
    pass.end();

    if (readback && !this.readBusy) {
      enc.copyBufferToBuffer(this.argsBuffer, 0, this.readBuffer, 0, 16);
      this.copying = true;
    }
  }

  /** Start the async readback of the live particle count. Called after submit. */
  afterSubmit(): void {
    if (this.disposed || !this.copying || this.readBusy) return;
    this.copying = false;
    this.readBusy = true;
    const buffer = this.readBuffer;
    buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (this.disposed) {
        this.readBusy = false;
        return;
      }
      const data = new Uint32Array(buffer.getMappedRange());
      this.live = data[1] ?? 0;
      buffer.unmap();
      this.readBusy = false;
    }).catch(() => {
      this.readBusy = false;
    });
  }

  /** Draw the live particles with one indirect call. Called inside the main render pass. */
  draw(pass: GPURenderPassEncoder): boolean {
    if (this.disposed) return false;
    pass.setPipeline(this.host.pipelines[this.blend]);
    pass.setBindGroup(0, this.host.cameraBind);
    pass.setBindGroup(1, this.drawBind);
    pass.drawIndirect(this.argsBuffer, 0);
    return true;
  }

  private createDrawBind(): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.host.emitterLayout,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer: this.particlesBuffer } },
        { binding: 2, resource: { buffer: this.visibleBuffer } },
        { binding: 3, resource: this.texture.gpu.createView() },
        { binding: 4, resource: this.host.vfxSampler },
      ],
    });
  }

  private apply(o: VfxOptions): void {
    if (o.texture !== undefined && o.texture !== this.texture) {
      this.texture = o.texture;
      this.drawBind = this.createDrawBind();
    }
    if (o.at) this.at = [o.at[0], o.at[1], o.at[2]];
    if (o.spread !== undefined) this.spread = Math.max(0, o.spread);
    if (o.velocity) this.velocity = [o.velocity[0], o.velocity[1], o.velocity[2]];
    if (o.speed !== undefined) this.speed = Math.max(0, o.speed);
    if (o.gravity) this.gravity = [o.gravity[0], o.gravity[1], o.gravity[2]];
    if (o.drag !== undefined) this.drag = Math.max(0, o.drag);
    if (o.life !== undefined) {
      if (typeof o.life === 'number') {
        this.lifeMin = this.lifeMax = Math.max(0.01, o.life);
      } else {
        const a = Math.max(0.01, o.life[0]);
        const b = Math.max(0.01, o.life[1]);
        this.lifeMin = Math.min(a, b);
        this.lifeMax = Math.max(a, b);
      }
    }
    if (o.size !== undefined) {
      if (typeof o.size === 'number') {
        this.sizeStart = this.sizeEnd = Math.max(0, o.size);
      } else {
        this.sizeStart = Math.max(0, o.size[0]);
        this.sizeEnd = Math.max(0, o.size[1]);
      }
    }
    if (o.color !== undefined) this.colorA = toRgba(o.color);
    if (o.colorEnd !== undefined) this.colorB = toRgba(o.colorEnd);
    if (o.rotation !== undefined) {
      if (typeof o.rotation === 'number') {
        this.rotationMin = this.rotationMax = o.rotation;
      } else {
        this.rotationMin = Math.min(o.rotation[0], o.rotation[1]);
        this.rotationMax = Math.max(o.rotation[0], o.rotation[1]);
      }
    }
    if (o.shape !== undefined) this.shape = o.shape;
    if (o.coneAngle !== undefined) this.coneAngle = Math.max(0, Math.min(Math.PI, o.coneAngle));
    if (o.spin !== undefined) this.spin = o.spin;
    if (o.turbulence !== undefined) this.turbulence = Math.max(0, o.turbulence);
    if (o.blend !== undefined) this.blend = o.blend === 'alpha' ? 'alpha' : 'add';
    if (o.intensity !== undefined) this.intensity = Math.max(0, o.intensity);
    if (o.active !== undefined) this.active = !!o.active;
    if (o.rate !== undefined) {
      this.rate = Math.max(0, o.rate);
      this.autoRate = false;
    }
    if (this.autoRate) {
      this.rate = this.max / Math.max(0.05, (this.lifeMin + this.lifeMax) * 0.5);
    }
  }
}
