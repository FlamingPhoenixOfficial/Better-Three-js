import { type GeometryData, type MeshDef } from '../meshes';
import { type Vec3 } from '../core/math';
import type { Color } from '../types';
export interface NaniteBuildOptions {
    /** Max triangles per cluster (8 to 256). Default 64. */
    clusterSize?: number;
    /** Max LOD levels, including full detail (1 to 6). Default 4. */
    levels?: number;
    /** Target triangle ratio for each coarser level (0.1 to 0.9). Default 0.5. */
    ratio?: number;
}
export interface NaniteMeshData {
    /** Interleaved vertex data for every cluster, 8 floats per vertex. */
    readonly vertices: Float32Array;
    /** Global vertex indices into `vertices`, grouped per cluster. */
    readonly indices: Uint32Array;
    /** Cluster descriptors, 12 words per cluster. */
    readonly clusters: Float32Array;
    /** World-space geometric error per LOD level (8 slots). */
    readonly lodErrors: Float32Array;
    readonly clusterCount: number;
    readonly lodCount: number;
    readonly clusterSize: number;
    /** Source triangle count. */
    readonly triangles: number;
    /** Triangle count per LOD level. */
    readonly lodTriangles: Uint32Array;
    /** Bounding radius of the source mesh. */
    readonly radius: number;
}
/**
 * Split a mesh into clusters and build a chain of simplified LOD levels.
 * Pure CPU work: useful for tests and for pre-baking geometry caches.
 */
export declare function buildNaniteMesh(geometry: GeometryData, options?: NaniteBuildOptions): NaniteMeshData;
/** What a Nanite object needs from the renderer. Use game.nanite() instead of building this by hand. */
export interface NaniteHost {
    readonly device: GPUDevice;
    readonly cullLayout: GPUBindGroupLayout;
    readonly drawLayout: GPUBindGroupLayout;
    readonly cullCameraBind: GPUBindGroup;
    readonly drawCameraBind: GPUBindGroup;
    readonly cullPipeline: GPUComputePipeline;
    readonly drawPipeline: GPURenderPipeline;
    readonly shadowPipeline: GPURenderPipeline;
    readonly shadowCameraBind: GPUBindGroup;
    /** Pixels per world unit at distance 1 for the current frame. */
    readonly screenScale: () => number;
    readonly remove: (nanite: Nanite) => void;
}
export interface NaniteOptions extends NaniteBuildOptions {
    /** Per-vertex tint. Default 0xffffff. */
    color?: Color;
    /** World position. Default [0, 0, 0]. */
    at?: Vec3;
    /** World rotation in radians (Euler). Default [0, 0, 0]. */
    rot?: Vec3;
    /** Uniform scale or [x, y, z]. Default 1. */
    scale?: number | Vec3;
    /** Screen-space error in pixels before a coarser LOD takes over. Default 2. */
    errorThreshold?: number;
    /** Cull and draw while true. Default true. */
    visible?: boolean;
    /** Flat-color every cluster by its chosen LOD level. Default false. */
    debugLod?: boolean;
}
export declare class Nanite {
    /** Source triangle count (full detail). */
    readonly triangles: number;
    /** Total clusters across all LOD levels. */
    readonly clusterCount: number;
    readonly lodCount: number;
    readonly lodTriangles: Uint32Array;
    readonly clusterSize: number;
    /** Bounding radius of the source mesh.  */
    readonly radius: number;
    visible: boolean;
    /** Screen-space error in pixels where a coarser LOD takes over. */
    errorThreshold: number;
    /** Color each cluster by its chosen LOD level (green = full detail, then yellow, orange, red, magenta, blue). */
    debugLod: boolean;
    private disposed;
    private readonly queue;
    private readonly host;
    private readonly cullPipeline;
    private readonly drawPipeline;
    private readonly shadowPipeline;
    private readonly cullCameraBind;
    private readonly drawCameraBind;
    private readonly shadowCameraBind;
    private readonly screenScale;
    private scaleX;
    private scaleY;
    private scaleZ;
    private at;
    private rot;
    private color;
    private readonly lodErrors;
    private readonly verticesBuffer;
    private readonly indicesBuffer;
    private readonly clustersBuffer;
    private readonly visibleBuffer;
    private readonly argsBuffer;
    private readonly paramsBuffer;
    private readonly cullBind;
    private readonly drawBind;
    private readonly paramsData;
    private readonly paramsF32;
    private readonly paramsU32;
    private readonly argsReset;
    constructor(host: NaniteHost, mesh: MeshDef, options?: NaniteOptions);
    /** Change position, rotation, scale, color, error threshold or visibility. */
    set(options: Omit<NaniteOptions, keyof NaniteBuildOptions>): void;
    /** Cull clusters and pick LOD levels on the GPU. Called before the main render pass. */
    simulate(encoder: GPUCommandEncoder): void;
    /** Draw every visible cluster with one indirect call. Called inside the main render pass. */
    draw(pass: GPURenderPassEncoder): boolean;
    /** Draw visible clusters into the shadow map. Called inside the shadow render pass. */
    drawShadow(pass: GPURenderPassEncoder): boolean;
    dispose(): void;
    private apply;
}
