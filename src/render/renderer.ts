// WebGPU renderer: instanced mesh batches, GPU culling (compute shader),
// indirect draws and one directional shadow map. Everything is written from scratch.

import { geometryOf, type MeshDef } from '../meshes';
import {
  frustumPlanes, mat4LookAt, mat4Multiply, mat4Ortho, mat4Perspective, type Vec3,
} from '../core/math';
import { toRgba } from '../core/color';
import { CULL_WGSL, MAIN_WGSL } from './shaders';
import { VFX_DRAW_WGSL, VFX_SIM_WGSL, VFX_SORT_WGSL } from './vfx-shaders';
import { Vfx, type VfxBlend, type VfxHost, type VfxOptions } from './vfx';
import { NANITE_CULL_WGSL, NANITE_DRAW_WGSL } from './nanite-shaders';
import { Nanite, type NaniteHost, type NaniteOptions } from './nanite';
import type { Texture } from '../types';
import type { GPU } from '../gpu/device';
import { MaterialSystem, type ShaderMaterial, type MeshShaderMaterial, type ShaderMaterialDescriptor } from '../modules/materials';
import { AutomaticPostProcessing, type PostProcessingOptions } from '../modules/automatic-post-processing';

export const INSTANCE_FLOATS = 16;
const INSTANCE_BYTES = 64;
const CAMERA_BYTES = 512;
const SHADOW_SIZE = 2048;
const VERTEX_BYTES = 32;

export interface LightOptions {
  /** Direction towards the light. */
  direction?: [number, number, number];
  color?: number | [number, number, number];
  intensity?: number;
  ambient?: number | [number, number, number];
  shadows?: boolean;
  /** Half-size of the shadow area around the camera target. */
  shadowExtent?: number;
}

export interface Batch {
  readonly idx: number;
  readonly key: string;
  readonly mesh: MeshDef;
  readonly texture: Texture;
  readonly material: MeshShaderMaterial | null;
  readonly radius: number;
  readonly entities: number[];
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly indexCount: number;
  capacity: number;
  data: Float32Array;
  instanceBuffer: GPUBuffer | null;
  visibleBuffer: GPUBuffer | null;
  argsBuffer: GPUBuffer | null;
  paramsBuffer: GPUBuffer | null;
  cullBind: GPUBindGroup | null;
  renderBind: GPUBindGroup | null;
  shadowBind: GPUBindGroup | null;
  activeCount: number;
}

const VERTEX_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: VERTEX_BYTES,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
  ],
};

export class Renderer {
  readonly device: GPUDevice;
  /** Shader material factory and GPU pipeline cache for custom render passes. */
  readonly materials: MaterialSystem;
  /** Renderer-managed final composite; disabled until configured. */
  readonly postProcessing: AutomaticPostProcessing;
  readonly batches: Batch[] = [];
  readonly white: Texture;
  /** Default VFX sprite: a soft round glow. */
  readonly glowTexture: Texture;
  readonly vfxList: Vfx[] = [];
  readonly naniteList: Nanite[] = [];
  drawCalls = 0;
  /** CPU time spent encoding/submitting the latest frame, in ms. */
  cpuMs = 0;
  /** Total GPU time for measured cull, shadow and main passes, in ms. */
  gpuMs = 0;
  gpuCullMs = 0;
  gpuShadowMs = 0;
  gpuMainMs = 0;
  /** Number of active mesh batches and candidate instances submitted to culling. */
  activeBatchCount = 0;
  submittedInstances = 0;
  readonly gpuTimingSupported: boolean;

  lightDir: Vec3 = [0.45, 1, 0.35];
  lightColor: [number, number, number] = [1, 1, 1];
  lightIntensity = 1;
  ambient: [number, number, number] = [0.24, 0.28, 0.36];
  shadows = true;
  shadowExtent = 24;

  private readonly gpu: GPU;
  private readonly queue: GPUQueue;
  private readonly cullPipeline: GPUComputePipeline;
  private readonly mainPipeline: GPURenderPipeline;
  private readonly shadowPipeline: GPURenderPipeline;
  private readonly vfxSimPipeline: GPUComputePipeline;
  private readonly vfxPipelines: Record<VfxBlend, GPURenderPipeline>;
  private readonly vfxHost: VfxHost;
  private readonly naniteHost: NaniteHost;
  private naniteProjScale = 1 / Math.tan((55 * Math.PI) / 360);
  private readonly querySet: GPUQuerySet | null = null;
  private readonly queryResolve: GPUBuffer | null = null;
  private readonly queryRead: GPUBuffer | null = null;
  private queryBusy = false;
  gpuSampleCount = 0;
  private readonly cameraBuffer: GPUBuffer;
  private readonly cameraData = new Float32Array(CAMERA_BYTES / 4);
  private readonly cameraCullBind: GPUBindGroup;
  private readonly cameraRenderBind: GPUBindGroup;
  private readonly cameraShadowBind: GPUBindGroup;
  private readonly cullLayout1: GPUBindGroupLayout;
  private readonly renderLayout1: GPUBindGroupLayout;
  private readonly shadowLayout1: GPUBindGroupLayout;
  private readonly sampler: GPUSampler;
  private readonly vfxSampler: GPUSampler;
  private readonly shadowSampler: GPUSampler;
  private readonly shadowTexture: GPUTexture;
  private readonly shadowView: GPUTextureView;
  private depthTexture: GPUTexture | null = null;
  private sceneColorTexture: GPUTexture | null = null;
  private sceneColorView: GPUTextureView | null = null;
  private depthView: GPUTextureView | null = null;
  private width = 0;
  private height = 0;
  private cameraNear = 0.1;
  private cameraFar = 500;
  private batchMap = new Map<string, Batch>();
  private meshIds = new WeakMap<MeshDef, number>();
  private nextMeshId = 1;
  private nextTextureId = 1;
  private readonly materialIds = new WeakMap<MeshShaderMaterial, number>();
  private nextMaterialId = 1;
  private readonly argsReset = new Uint32Array(5);
  private readonly paramsScratch = new ArrayBuffer(16);
  private readonly paramsU32 = new Uint32Array(this.paramsScratch);
  private readonly paramsF32 = new Float32Array(this.paramsScratch);

  constructor(gpu: GPU) {
    this.gpu = gpu;
    this.device = gpu.device;
    this.gpuTimingSupported = gpu.timestamps;
    this.materials = new MaterialSystem(this.device, gpu.format);
    this.postProcessing = new AutomaticPostProcessing(this.device, gpu.format);
    this.queue = gpu.device.queue;
    const device = gpu.device;

    // 1x1 white texture for untextured meshes.
    const whiteTexture = device.createTexture({
      size: [1, 1, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.queue.writeTexture(
      { texture: whiteTexture },
      new Uint8Array([255, 255, 255, 255]),
      { bytesPerRow: 4, rowsPerImage: 1 },
      { width: 1, height: 1 },
    );
    this.white = { id: 0, gpu: whiteTexture };
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });

    // Default VFX sprite: white with alpha that falls off to the edge (soft glow).
    const glowSize = 64;
    const glowData = new Uint8Array(glowSize * glowSize * 4);
    for (let y = 0; y < glowSize; y++) {
      for (let x = 0; x < glowSize; x++) {
        const dx = ((x + 0.5) / glowSize) * 2 - 1;
        const dy = ((y + 0.5) / glowSize) * 2 - 1;
        const f = Math.max(0, 1 - Math.hypot(dx, dy));
        const o = (y * glowSize + x) * 4;
        glowData[o] = 255;
        glowData[o + 1] = 255;
        glowData[o + 2] = 255;
        glowData[o + 3] = Math.round(f * f * 255);
      }
    }
    const glowGpu = device.createTexture({
      size: [glowSize, glowSize, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.queue.writeTexture(
      { texture: glowGpu },
      glowData,
      { bytesPerRow: glowSize * 4, rowsPerImage: glowSize },
      { width: glowSize, height: glowSize },
    );
    this.glowTexture = { id: 0, gpu: glowGpu };
    this.vfxSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    // Shadow map.
    this.shadowTexture = device.createTexture({
      size: [SHADOW_SIZE, SHADOW_SIZE, 1],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.shadowView = this.shadowTexture.createView();
    this.shadowSampler = device.createSampler({ compare: 'less', magFilter: 'nearest', minFilter: 'nearest' });

    // Camera + light uniforms.
    this.cameraBuffer = device.createBuffer({
      size: CAMERA_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Pipelines.
    const cullModule = device.createShaderModule({ code: CULL_WGSL, label: 'cull' });
    this.cullPipeline = device.createComputePipeline({
      layout: 'auto',
      label: 'cull',
      compute: { module: cullModule, entryPoint: 'main' },
    });

    const mainModule = device.createShaderModule({ code: MAIN_WGSL, label: 'main' });
    this.mainPipeline = device.createRenderPipeline({
      layout: 'auto',
      label: 'main',
      vertex: { module: mainModule, entryPoint: 'vs', buffers: [VERTEX_LAYOUT] },
      fragment: { module: mainModule, entryPoint: 'fs', targets: [{ format: gpu.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });
    this.shadowPipeline = device.createRenderPipeline({
      layout: 'auto',
      label: 'shadow',
      vertex: { module: mainModule, entryPoint: 'vsShadow', buffers: [VERTEX_LAYOUT] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 2,
        depthBiasSlopeScale: 2.0,
      },
    });

    this.cullLayout1 = this.cullPipeline.getBindGroupLayout(1);
    this.renderLayout1 = this.mainPipeline.getBindGroupLayout(1);
    this.shadowLayout1 = this.shadowPipeline.getBindGroupLayout(1);

    // VFX (particles): compute simulation + two billboard pipelines (additive, alpha).
    const vfxSimModule = device.createShaderModule({ code: VFX_SIM_WGSL, label: 'vfx-sim' });
    this.vfxSimPipeline = device.createComputePipeline({
      layout: 'auto',
      label: 'vfx-sim',
      compute: { module: vfxSimModule, entryPoint: 'simulate' },
    });
    const vfxSimLayout = this.vfxSimPipeline.getBindGroupLayout(0);
    const vfxCameraLayout = device.createBindGroupLayout({
      label: 'vfx-camera',
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });
    const vfxEmitterLayout = device.createBindGroupLayout({
      label: 'vfx-emitter',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      ],
    });
    const vfxCameraBind = device.createBindGroup({
      layout: vfxCameraLayout,
      entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
    });
    const vfxDrawModule = device.createShaderModule({ code: VFX_DRAW_WGSL, label: 'vfx-draw' });
    const vfxLayout = device.createPipelineLayout({
      label: 'vfx',
      bindGroupLayouts: [vfxCameraLayout, vfxEmitterLayout],
    });
    const makeVfxPipeline = (blend: GPUBlendState): GPURenderPipeline => device.createRenderPipeline({
      layout: vfxLayout,
      label: 'vfx',
      vertex: { module: vfxDrawModule, entryPoint: 'vsParticles' },
      fragment: {
        module: vfxDrawModule,
        entryPoint: 'fsParticles',
        targets: [{ format: gpu.format, blend }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });
    this.vfxPipelines = {
      add: makeVfxPipeline({
        color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
      }),
      alpha: makeVfxPipeline({
        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      }),
    };
    // Depth sort for alpha-blended particles (bucket sort in compute).
    const vfxSortModule = device.createShaderModule({ code: VFX_SORT_WGSL, label: 'vfx-sort' });
    const vfxSortLayout = device.createBindGroupLayout({
      label: 'vfx-sort',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 7, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const vfxSortPipelineLayout = device.createPipelineLayout({
      label: 'vfx-sort',
      bindGroupLayouts: [vfxSortLayout],
    });
    const makeSortPipeline = (entryPoint: string): GPUComputePipeline => device.createComputePipeline({
      layout: vfxSortPipelineLayout,
      label: `vfx-${entryPoint}`,
      compute: { module: vfxSortModule, entryPoint },
    });
    this.vfxHost = {
      device,
      simLayout: vfxSimLayout,
      emitterLayout: vfxEmitterLayout,
      cameraBind: vfxCameraBind,
      cameraBuffer: this.cameraBuffer,
      glowTexture: this.glowTexture,
      vfxSampler: this.vfxSampler,
      simPipeline: this.vfxSimPipeline,
      pipelines: this.vfxPipelines,
      sortLayout: vfxSortLayout,
      sortClearPipeline: makeSortPipeline('sortClear'),
      sortRangePipeline: makeSortPipeline('sortRange'),
      sortCountPipeline: makeSortPipeline('sortCount'),
      sortScanPipeline: makeSortPipeline('sortScan'),
      sortScatterPipeline: makeSortPipeline('sortScatter'),
      sortGatherPipeline: makeSortPipeline('sortGather'),
      remove: (vfx) => {
        const i = this.vfxList.indexOf(vfx);
        if (i >= 0) this.vfxList.splice(i, 1);
      },
    };

    // Nanite-style virtual geometry: GPU cluster culling + LOD pick + one indirect draw.
    // Explicit layouts so the draw and shadow pipelines share the same group 1 bind group.
    const naniteCullModule = device.createShaderModule({ code: NANITE_CULL_WGSL, label: 'nanite-cull' });
    const naniteDrawModule = device.createShaderModule({ code: NANITE_DRAW_WGSL, label: 'nanite-draw' });
    const naniteCullCamLayout = device.createBindGroupLayout({
      label: 'nanite-cull-camera',
      entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }],
    });
    const naniteCullLayout = device.createBindGroupLayout({
      label: 'nanite-cull',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const naniteDrawCamLayout = device.createBindGroupLayout({
      label: 'nanite-draw-camera',
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      ],
    });
    const naniteShadowCamLayout = device.createBindGroupLayout({
      label: 'nanite-shadow-camera',
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });
    const naniteDrawLayout = device.createBindGroupLayout({
      label: 'nanite-draw',
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
      ],
    });
    const naniteCullPipeline = device.createComputePipeline({
      layout: device.createPipelineLayout({ label: 'nanite-cull', bindGroupLayouts: [naniteCullCamLayout, naniteCullLayout] }),
      label: 'nanite-cull',
      compute: { module: naniteCullModule, entryPoint: 'main' },
    });
    const naniteDrawPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ label: 'nanite-draw', bindGroupLayouts: [naniteDrawCamLayout, naniteDrawLayout] }),
      label: 'nanite-draw',
      vertex: { module: naniteDrawModule, entryPoint: 'vs' },
      fragment: { module: naniteDrawModule, entryPoint: 'fs', targets: [{ format: gpu.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });
    const naniteShadowPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ label: 'nanite-shadow', bindGroupLayouts: [naniteShadowCamLayout, naniteDrawLayout] }),
      label: 'nanite-shadow',
      vertex: { module: naniteDrawModule, entryPoint: 'vsShadow' },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 2,
        depthBiasSlopeScale: 2.0,
      },
    });
    this.naniteHost = {
      device,
      cullLayout: naniteCullLayout,
      drawLayout: naniteDrawLayout,
      cullCameraBind: device.createBindGroup({
        layout: naniteCullCamLayout,
        entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
      }),
      drawCameraBind: device.createBindGroup({
        layout: naniteDrawCamLayout,
        entries: [
          { binding: 0, resource: { buffer: this.cameraBuffer } },
          { binding: 1, resource: this.shadowView },
          { binding: 2, resource: this.shadowSampler },
        ],
      }),
      cullPipeline: naniteCullPipeline,
      drawPipeline: naniteDrawPipeline,
      shadowPipeline: naniteShadowPipeline,
      shadowCameraBind: device.createBindGroup({
        layout: naniteShadowCamLayout,
        entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
      }),
      screenScale: () => 0.5 * Math.max(1, this.height) * this.naniteProjScale,
      remove: (nanite) => {
        const i = this.naniteList.indexOf(nanite);
        if (i >= 0) this.naniteList.splice(i, 1);
      },
    };

    // GPU pass timing, when the device supports timestamp queries.
    if (gpu.timestamps) {
      this.querySet = device.createQuerySet({ type: 'timestamp', count: 6 });
      this.queryResolve = device.createBuffer({
        size: 256,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
      this.queryRead = device.createBuffer({
        size: 48,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
    }

    this.cameraCullBind = device.createBindGroup({
      layout: this.cullPipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
    });
    this.cameraRenderBind = device.createBindGroup({
      layout: this.mainPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.cameraBuffer } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSampler },
      ],
    });
    this.cameraShadowBind = device.createBindGroup({
      layout: this.shadowPipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
    });
  }

  /** Create a cached custom WGSL material for use in application render passes. */
  createMaterial(descriptor: ShaderMaterialDescriptor): Promise<ShaderMaterial> {
    return this.materials.create(descriptor);
  }

  /** Create a shader material that can be assigned directly to World mesh entities. */
  createMeshMaterial(descriptor: ShaderMaterialDescriptor): Promise<MeshShaderMaterial> {
    return this.materials.createMeshMaterial(
      descriptor,
      this.mainPipeline.getBindGroupLayout(0),
      this.renderLayout1,
      [VERTEX_LAYOUT],
    );
  }

  async configurePostProcessing(options: PostProcessingOptions = {}): Promise<void> {
    await this.postProcessing.configure(options);
    this.sceneColorTexture?.destroy();
    this.sceneColorTexture = null;
    this.sceneColorView = null;
    if (this.postProcessing.enabled) this.createSceneColorTarget();
  }

  private createSceneColorTarget(): void {
    this.sceneColorTexture?.destroy();
    this.sceneColorTexture = this.device.createTexture({
      size: [Math.max(1, this.width), Math.max(1, this.height), 1],
      format: this.gpu.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.sceneColorView = this.sceneColorTexture.createView();
  }

  setLight(opts: LightOptions): void {
    if (opts.direction) this.lightDir = [opts.direction[0], opts.direction[1], opts.direction[2]];
    if (opts.color !== undefined) {
      const c = toRgba(opts.color);
      this.lightColor = [c[0], c[1], c[2]];
    }
    if (opts.intensity !== undefined) this.lightIntensity = opts.intensity;
    if (opts.ambient !== undefined) {
      const c = toRgba(opts.ambient);
      this.ambient = [c[0], c[1], c[2]];
    }
    if (opts.shadows !== undefined) this.shadows = opts.shadows;
    if (opts.shadowExtent !== undefined) this.shadowExtent = Math.max(1, opts.shadowExtent);
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height && this.depthView) return;
    this.width = width;
    this.height = height;
    this.depthTexture?.destroy();
    this.depthTexture = this.device.createTexture({
      size: [Math.max(1, width), Math.max(1, height), 1],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.depthView = this.depthTexture.createView();
    if (this.postProcessing.enabled) this.createSceneColorTarget();
  }

  createTexture(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Texture {
    const width = source.width;
    const height = source.height;
    const gpu = this.device.createTexture({
      size: [width, height, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.queue.copyExternalImageToTexture(
      { source: source as GPUCopyExternalImageSource },
      { texture: gpu },
      [width, height],
    );
    return { id: this.nextTextureId++, gpu };
  }

  async loadTexture(url: string): Promise<Texture> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load texture "${url}" (${res.status}).`);
    const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY' });
    const texture = this.createTexture(bitmap);
    bitmap.close();
    return texture;
  }

  /** Find or make the draw batch for a mesh + texture pair. */
  batchFor(mesh: MeshDef, texture?: Texture, material?: MeshShaderMaterial): Batch {
    const tex = texture ?? this.white;
    let materialId = 0;
    if (material) {
      materialId = this.materialIds.get(material) ?? 0;
      if (materialId === 0) {
        materialId = this.nextMaterialId++;
        this.materialIds.set(material, materialId);
      }
    }
    let meshId = this.meshIds.get(mesh);
    if (meshId === undefined) {
      meshId = this.nextMeshId++;
      this.meshIds.set(mesh, meshId);
    }
    const key = `${meshId}:${tex.id}:${materialId}`;
    const existing = this.batchMap.get(key);
    if (existing) return existing;

    const geo = geometryOf(mesh);
    const vertexBuffer = this.device.createBuffer({
      size: geo.vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.queue.writeBuffer(vertexBuffer, 0, geo.vertices);
    const indexBuffer = this.device.createBuffer({
      size: geo.indices.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    this.queue.writeBuffer(indexBuffer, 0, geo.indices);

    const batch: Batch = {
      idx: this.batches.length,
      key,
      mesh,
      texture: tex,
      material: material ?? null,
      radius: geo.radius,
      entities: [],
      vertexBuffer,
      indexBuffer,
      indexCount: geo.indices.length,
      capacity: 0,
      data: new Float32Array(0),
      instanceBuffer: null,
      visibleBuffer: null,
      argsBuffer: null,
      paramsBuffer: null,
      cullBind: null,
      renderBind: null,
      shadowBind: null,
      activeCount: 0,
    };
    this.batchMap.set(key, batch);
    this.batches.push(batch);
    return batch;
  }

  /** Make sure a batch can hold `count` instances. Grows GPU buffers when needed. */
  reserveBatch(batch: Batch, count: number): void {
    if (count <= batch.capacity) return;
    let cap = batch.capacity || 32;
    while (cap < count) cap *= 2;
    batch.capacity = cap;
    batch.data = new Float32Array(cap * INSTANCE_FLOATS);

    batch.instanceBuffer?.destroy();
    batch.visibleBuffer?.destroy();
    batch.argsBuffer?.destroy();
    batch.paramsBuffer?.destroy();

    const device = this.device;
    batch.instanceBuffer = device.createBuffer({
      size: cap * INSTANCE_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    batch.visibleBuffer = device.createBuffer({
      size: cap * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    batch.argsBuffer = device.createBuffer({
      size: 20,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
    });
    batch.paramsBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.argsReset.fill(0);
    this.argsReset[0] = batch.indexCount;
    this.queue.writeBuffer(batch.argsBuffer, 0, this.argsReset);

    batch.cullBind = device.createBindGroup({
      layout: this.cullLayout1,
      entries: [
        { binding: 0, resource: { buffer: batch.paramsBuffer } },
        { binding: 1, resource: { buffer: batch.instanceBuffer } },
        { binding: 2, resource: { buffer: batch.visibleBuffer } },
        { binding: 3, resource: { buffer: batch.argsBuffer } },
      ],
    });
    batch.renderBind = device.createBindGroup({
      layout: this.renderLayout1,
      entries: [
        { binding: 0, resource: { buffer: batch.visibleBuffer } },
        { binding: 1, resource: { buffer: batch.instanceBuffer } },
        { binding: 2, resource: batch.texture.gpu.createView() },
        { binding: 3, resource: this.sampler },
      ],
    });
    batch.shadowBind = device.createBindGroup({
      layout: this.shadowLayout1,
      entries: [
        { binding: 0, resource: { buffer: batch.visibleBuffer } },
        { binding: 1, resource: { buffer: batch.instanceBuffer } },
      ],
    });
  }

  /** Send one batch's instance data and culling parameters to the GPU. */
  uploadBatch(batch: Batch, count: number): void {
    batch.activeCount = count;
    if (count <= 0 || !batch.instanceBuffer || !batch.paramsBuffer) return;
    this.queue.writeBuffer(batch.instanceBuffer, 0, batch.data.subarray(0, count * INSTANCE_FLOATS));
    this.paramsU32[0] = count;
    this.paramsF32[1] = batch.radius;
    this.paramsU32[2] = 0;
    this.paramsU32[3] = 0;
    this.queue.writeBuffer(batch.paramsBuffer, 0, this.paramsU32);
  }

  /** Write camera, frustum and light data for this frame. */
  writeCamera(eye: Vec3, target: Vec3, fovY: number, near: number, far: number): void {
    const aspect = Math.max(1, this.width) / Math.max(1, this.height);
    this.cameraNear = near;
    this.cameraFar = far;
    this.naniteProjScale = 1 / Math.tan(fovY * 0.5);
    const view = mat4LookAt(eye, target);
    const proj = mat4Perspective(fovY, aspect, near, far);
    const vp = mat4Multiply(proj, view);
    const d = this.cameraData;
    d.set(vp, 0);

    let lx = this.lightDir[0], ly = this.lightDir[1], lz = this.lightDir[2];
    const len = Math.hypot(lx, ly, lz) || 1;
    lx /= len; ly /= len; lz /= len;
    const ext = this.shadowExtent;
    const dist = ext * 2;
    const lightPos: Vec3 = [target[0] + lx * dist, target[1] + ly * dist, target[2] + lz * dist];
    const up: Vec3 = Math.abs(ly) > 0.98 ? [0, 0, 1] : [0, 1, 0];
    const lview = mat4LookAt(lightPos, target, up);
    const lproj = mat4Ortho(-ext, ext, -ext, ext, 0.1, dist * 2);
    d.set(mat4Multiply(lproj, lview), 16);
    frustumPlanes(vp, d.subarray(32, 56));
    d[56] = eye[0]; d[57] = eye[1]; d[58] = eye[2]; d[59] = 1;
    d[60] = lx; d[61] = ly; d[62] = lz; d[63] = 0;
    d[64] = this.lightColor[0]; d[65] = this.lightColor[1]; d[66] = this.lightColor[2]; d[67] = this.lightIntensity;
    d[68] = this.ambient[0]; d[69] = this.ambient[1]; d[70] = this.ambient[2]; d[71] = 0;
    // misc.x: 1 when shadows are on. The shader skips the shadow map when it is 0.
    d[72] = this.shadows ? 1 : 0; d[73] = 0; d[74] = 0; d[75] = 0;
    // Camera right and up vectors, used to billboard VFX sprites.
    d[76] = view[0]; d[77] = view[4]; d[78] = view[8]; d[79] = 0;
    d[80] = view[1]; d[81] = view[5]; d[82] = view[9]; d[83] = 0;
    // Camera forward vector, used to sort alpha-blended particles by depth.
    d[84] = -view[2]; d[85] = -view[6]; d[86] = -view[10]; d[87] = 0;
    this.queue.writeBuffer(this.cameraBuffer, 0, d);
  }

  /** Add a GPU particle emitter to the scene. */
  createVfx(options: VfxOptions = {}): Vfx {
    const vfx = new Vfx(this.vfxHost, options);
    this.vfxList.push(vfx);
    return vfx;
  }

  /** Add a Nanite-style virtualized mesh: GPU cluster culling, LOD selection and one indirect draw. */
  createNanite(mesh: MeshDef, options: NaniteOptions = {}): Nanite {
    const nanite = new Nanite(this.naniteHost, mesh, options);
    this.naniteList.push(nanite);
    return nanite;
  }

  /** Current sampleable depth texture, useful for depth-aware post-processing. */
  get depthTextureResource(): GPUTexture | null {
    return this.depthTexture;
  }

  /** Run culling, shadows and the main pass. Pass an output view to render offscreen. */
  render(clear: [number, number, number, number], dt = 1 / 60, targetView?: GPUTextureView): number {
    if (!this.depthView) return 0;
    const cpuStart = performance.now();
    const active: Batch[] = [];
    for (const b of this.batches) {
      if (b.activeCount > 0 && b.cullBind && b.renderBind && b.shadowBind) active.push(b);
    }
    this.activeBatchCount = active.length;
    this.submittedInstances = active.reduce((total, batch) => total + batch.activeCount, 0);
    const timing = this.querySet !== null && !this.queryBusy;
    const timedCull = timing && active.length > 0;
    const timedShadow = timedCull && this.shadows;
    const enc = this.device.createCommandEncoder();
    // VFX simulation runs before culling and drawing so the args are ready.
    for (const v of this.vfxList) v.simulate(enc, dt);
    for (const n of this.naniteList) n.simulate(enc);
    if (active.length > 0) {
      for (const b of active) {
        this.argsReset[0] = b.indexCount;
        this.queue.writeBuffer(b.argsBuffer!, 0, this.argsReset);
      }
      const cpass = enc.beginComputePass(timedCull ? {
        timestampWrites: {
          querySet: this.querySet!,
          beginningOfPassWriteIndex: 0,
          endOfPassWriteIndex: 1,
        },
      } : undefined);
      cpass.setPipeline(this.cullPipeline);
      cpass.setBindGroup(0, this.cameraCullBind);
      for (const b of active) {
        cpass.setBindGroup(1, b.cullBind!);
        cpass.dispatchWorkgroups(Math.ceil(b.activeCount / 64));
      }
      cpass.end();
    }

    // Shadow map: batches, then Nanite clusters. Runs even when only Nanite is visible.
    const shadowNanite = this.shadows ? this.naniteList.filter((n) => n.visible) : [];
    if (this.shadows && (active.length > 0 || shadowNanite.length > 0)) {
      const spass = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.shadowView,
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
        ...(timedShadow ? {
          timestampWrites: {
            querySet: this.querySet!,
            beginningOfPassWriteIndex: 2,
            endOfPassWriteIndex: 3,
          },
        } : {}),
      });
      if (active.length > 0) {
        spass.setPipeline(this.shadowPipeline);
        spass.setBindGroup(0, this.cameraShadowBind);
        for (const b of active) {
          spass.setBindGroup(1, b.shadowBind!);
          spass.setVertexBuffer(0, b.vertexBuffer);
          spass.setIndexBuffer(b.indexBuffer, 'uint32');
          spass.drawIndexedIndirect(b.argsBuffer!, 0);
        }
      }
      for (const n of shadowNanite) n.drawShadow(spass);
      spass.end();
    }

    const outputView = targetView ?? this.gpu.context.getCurrentTexture().createView();
    const colorView = this.postProcessing.enabled ? this.sceneColorView! : outputView;
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: colorView,
        clearValue: { r: clear[0], g: clear[1], b: clear[2], a: clear[3] },
        loadOp: 'clear',
        storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: this.depthView,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
      ...(timing ? {
        timestampWrites: {
          querySet: this.querySet!,
          beginningOfPassWriteIndex: 4,
          endOfPassWriteIndex: 5,
        },
      } : {}),
    });
    let draws = 0;
    if (active.length > 0) {
      // Reuse stable pipeline/camera/material state across adjacent compatible batches.
      let boundMaterial: MeshShaderMaterial | null | undefined;
      for (const b of active) {
        if (b.material) {
          if (boundMaterial !== b.material) {
            b.material.bindMeshState(pass, this.cameraRenderBind);
            boundMaterial = b.material;
          }
          b.material.bindMeshBatch(pass, b.renderBind!);
        } else {
          if (boundMaterial !== null) {
            pass.setPipeline(this.mainPipeline);
            pass.setBindGroup(0, this.cameraRenderBind);
            boundMaterial = null;
          }
          pass.setBindGroup(1, b.renderBind!);
        }
        pass.setVertexBuffer(0, b.vertexBuffer);
        pass.setIndexBuffer(b.indexBuffer, 'uint32');
        pass.drawIndexedIndirect(b.argsBuffer!, 0);
        draws++;
      }
    }
    for (const n of this.naniteList) {
      if (n.draw(pass)) draws++;
    }
    // Particles draw after opaque geometry: depth-tested, not depth-writing.
    for (const v of this.vfxList) {
      if (v.draw(pass)) draws++;
    }
    pass.end();
    if (this.postProcessing.enabled) {
      this.postProcessing.encode(enc, this.sceneColorView!, outputView, {
        depth: this.depthView,
        near: this.cameraNear,
        far: this.cameraFar,
        width: this.width,
        height: this.height,
      });
    }
    if (timing) {
      enc.resolveQuerySet(this.querySet!, 0, 6, this.queryResolve!, 0);
      enc.copyBufferToBuffer(this.queryResolve!, 0, this.queryRead!, 0, 48);
    }
    this.queue.submit([enc.finish()]);
    for (const v of this.vfxList) v.afterSubmit();
    if (timing) {
      this.queryBusy = true;
      const buffer = this.queryRead!;
      buffer.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigUint64Array(buffer.getMappedRange());
        const elapsed = (start: number, end: number): number => t[end] >= t[start]
          ? Number(t[end] - t[start]) / 1e6
          : 0;
        this.gpuCullMs = timedCull ? elapsed(0, 1) : 0;
        this.gpuShadowMs = timedShadow ? elapsed(2, 3) : 0;
        this.gpuMainMs = elapsed(4, 5);
        this.gpuMs = this.gpuCullMs + this.gpuShadowMs + this.gpuMainMs;
        this.gpuSampleCount++;
        buffer.unmap();
        this.queryBusy = false;
      }).catch(() => {
        this.queryBusy = false;
      });
    }
    this.drawCalls = draws;
    this.cpuMs = performance.now() - cpuStart;
    return draws;
  }

  destroy(): void {
    for (const v of [...this.vfxList]) v.dispose();
    for (const n of [...this.naniteList]) n.dispose();
    for (const b of this.batches) {
      b.vertexBuffer.destroy();
      b.indexBuffer.destroy();
      b.instanceBuffer?.destroy();
      b.visibleBuffer?.destroy();
      b.argsBuffer?.destroy();
      b.paramsBuffer?.destroy();
    }
    this.batches.length = 0;
    this.batchMap.clear();
    this.depthTexture?.destroy();
    this.sceneColorTexture?.destroy();
    this.postProcessing.destroy();
    this.shadowTexture.destroy();
    this.cameraBuffer.destroy();
    this.white.gpu.destroy();
    this.glowTexture.gpu.destroy();
    this.querySet?.destroy();
    this.queryResolve?.destroy();
    this.queryRead?.destroy();
  }
}
