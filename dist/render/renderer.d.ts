import { type MeshDef } from '../meshes';
import { type Vec3 } from '../core/math';
import { Vfx, type VfxOptions } from './vfx';
import type { Texture } from '../types';
import type { GPU } from '../gpu/device';
export declare const INSTANCE_FLOATS = 16;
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
export declare class Renderer {
    readonly device: GPUDevice;
    readonly batches: Batch[];
    readonly white: Texture;
    /** Default VFX sprite: a soft round glow. */
    readonly glowTexture: Texture;
    readonly vfxList: Vfx[];
    drawCalls: number;
    /** GPU time of the main render pass in ms (last sample). 0 when not timed. */
    gpuMs: number;
    lightDir: Vec3;
    lightColor: [number, number, number];
    lightIntensity: number;
    ambient: [number, number, number];
    shadows: boolean;
    shadowExtent: number;
    private readonly gpu;
    private readonly queue;
    private readonly cullPipeline;
    private readonly mainPipeline;
    private readonly shadowPipeline;
    private readonly vfxSimPipeline;
    private readonly vfxPipelines;
    private readonly vfxHost;
    private readonly querySet;
    private readonly queryResolve;
    private readonly queryRead;
    private queryBusy;
    private readonly cameraBuffer;
    private readonly cameraData;
    private readonly cameraCullBind;
    private readonly cameraRenderBind;
    private readonly cameraShadowBind;
    private readonly cullLayout1;
    private readonly renderLayout1;
    private readonly shadowLayout1;
    private readonly sampler;
    private readonly vfxSampler;
    private readonly shadowSampler;
    private readonly shadowTexture;
    private readonly shadowView;
    private depthTexture;
    private depthView;
    private width;
    private height;
    private batchMap;
    private meshIds;
    private nextMeshId;
    private nextTextureId;
    private readonly argsReset;
    private readonly paramsScratch;
    private readonly paramsU32;
    private readonly paramsF32;
    constructor(gpu: GPU);
    setLight(opts: LightOptions): void;
    resize(width: number, height: number): void;
    createTexture(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Texture;
    loadTexture(url: string): Promise<Texture>;
    /** Find or make the draw batch for a mesh + texture pair. */
    batchFor(mesh: MeshDef, texture?: Texture): Batch;
    /** Make sure a batch can hold `count` instances. Grows GPU buffers when needed. */
    reserveBatch(batch: Batch, count: number): void;
    /** Send one batch's instance data and culling parameters to the GPU. */
    uploadBatch(batch: Batch, count: number): void;
    /** Write camera, frustum and light data for this frame. */
    writeCamera(eye: Vec3, target: Vec3, fovY: number, near: number, far: number): void;
    /** Add a GPU particle emitter to the scene. */
    createVfx(options?: VfxOptions): Vfx;
    /** Run culling, the shadow pass and the main pass, then submit. Returns the draw call count. */
    render(clear: [number, number, number, number], dt?: number): number;
    destroy(): void;
}
