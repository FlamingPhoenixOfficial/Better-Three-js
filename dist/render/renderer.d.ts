import { type MeshDef } from '../meshes';
import { type Vec3 } from '../core/math';
import { Vfx, type VfxOptions } from './vfx';
import { Nanite, type NaniteOptions } from './nanite';
import type { Texture } from '../types';
import type { GPU } from '../gpu/device';
import { MaterialSystem, type ShaderMaterial, type MeshShaderMaterial, type ShaderMaterialDescriptor } from '../modules/materials';
import { AutomaticPostProcessing, type PostProcessingOptions } from '../modules/automatic-post-processing';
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
export declare class Renderer {
    readonly device: GPUDevice;
    /** Shader material factory and GPU pipeline cache for custom render passes. */
    readonly materials: MaterialSystem;
    /** Renderer-managed final composite; disabled until configured. */
    readonly postProcessing: AutomaticPostProcessing;
    readonly batches: Batch[];
    readonly white: Texture;
    /** Default VFX sprite: a soft round glow. */
    readonly glowTexture: Texture;
    readonly vfxList: Vfx[];
    readonly naniteList: Nanite[];
    drawCalls: number;
    /** CPU time spent encoding/submitting the latest frame, in ms. */
    cpuMs: number;
    /** Total GPU time for measured cull, shadow and main passes, in ms. */
    gpuMs: number;
    gpuCullMs: number;
    gpuShadowMs: number;
    gpuMainMs: number;
    /** Number of active mesh batches and candidate instances submitted to culling. */
    activeBatchCount: number;
    submittedInstances: number;
    readonly gpuTimingSupported: boolean;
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
    private readonly naniteHost;
    private naniteProjScale;
    private readonly querySet;
    private readonly queryResolve;
    private readonly queryRead;
    private queryBusy;
    gpuSampleCount: number;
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
    private sceneColorTexture;
    private sceneColorView;
    private depthView;
    private width;
    private height;
    private cameraNear;
    private cameraFar;
    private batchMap;
    private meshIds;
    private nextMeshId;
    private nextTextureId;
    private readonly materialIds;
    private nextMaterialId;
    private readonly argsReset;
    private readonly paramsScratch;
    private readonly paramsU32;
    private readonly paramsF32;
    constructor(gpu: GPU);
    /** Create a cached custom WGSL material for use in application render passes. */
    createMaterial(descriptor: ShaderMaterialDescriptor): Promise<ShaderMaterial>;
    /** Create a shader material that can be assigned directly to World mesh entities. */
    createMeshMaterial(descriptor: ShaderMaterialDescriptor): Promise<MeshShaderMaterial>;
    configurePostProcessing(options?: PostProcessingOptions): Promise<void>;
    private createSceneColorTarget;
    setLight(opts: LightOptions): void;
    resize(width: number, height: number): void;
    createTexture(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Texture;
    loadTexture(url: string): Promise<Texture>;
    /** Find or make the draw batch for a mesh + texture pair. */
    batchFor(mesh: MeshDef, texture?: Texture, material?: MeshShaderMaterial): Batch;
    /** Make sure a batch can hold `count` instances. Grows GPU buffers when needed. */
    reserveBatch(batch: Batch, count: number): void;
    /** Send one batch's instance data and culling parameters to the GPU. */
    uploadBatch(batch: Batch, count: number): void;
    /** Write camera, frustum and light data for this frame. */
    writeCamera(eye: Vec3, target: Vec3, fovY: number, near: number, far: number): void;
    /** Add a GPU particle emitter to the scene. */
    createVfx(options?: VfxOptions): Vfx;
    /** Add a Nanite-style virtualized mesh: GPU cluster culling, LOD selection and one indirect draw. */
    createNanite(mesh: MeshDef, options?: NaniteOptions): Nanite;
    /** Current sampleable depth texture, useful for depth-aware post-processing. */
    get depthTextureResource(): GPUTexture | null;
    /** Run culling, shadows and the main pass. Pass an output view to render offscreen. */
    render(clear: [number, number, number, number], dt?: number, targetView?: GPUTextureView): number;
    destroy(): void;
}
