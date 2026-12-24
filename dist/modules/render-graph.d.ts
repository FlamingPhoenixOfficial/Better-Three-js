/**
 * Declarative WebGPU render graph.
 *
 * Passes declare texture reads and writes. Compilation derives producer/consumer
 * dependencies, topologically schedules passes and aliases compatible transient
 * textures whose lifetimes do not overlap. The graph encodes into a caller-owned
 * command encoder; submission and presentation remain owned by the renderer.
 */
export interface GraphTextureHandle {
    readonly id: number;
    readonly label: string;
}
export interface GraphPassContext {
    readonly device: GPUDevice;
    readonly encoder: GPUCommandEncoder;
    texture(handle: GraphTextureHandle): GPUTexture;
}
export interface GraphPassDescriptor {
    /** Unique pass name, also used by explicit `after` dependencies. */
    name: string;
    /** Textures sampled/read by this pass. */
    reads?: readonly GraphTextureHandle[];
    /** Textures written/rendered by this pass. */
    writes?: readonly GraphTextureHandle[];
    /** Additional ordering constraints for non-resource dependencies. */
    after?: readonly string[];
    /** Encode WebGPU work. Do not submit the command encoder here. */
    execute(context: GraphPassContext): void;
}
interface PassRecord extends GraphPassDescriptor {
    index: number;
}
/** A mutable graph description. Call compile() after declaring all resources and passes. */
export declare class RenderGraph {
    private nextResourceId;
    private readonly resources;
    private readonly passes;
    private readonly passNames;
    /** Declare a transient texture owned and lifetime-managed by the graph. */
    createTexture(descriptor: GPUTextureDescriptor): GraphTextureHandle;
    /** Import a texture owned by the caller. Imported textures are never destroyed by the graph. */
    importTexture(texture: GPUTexture, label?: string): GraphTextureHandle;
    /** Add a pass. Pass order is inferred from resource dependencies, not declaration order. */
    addPass(descriptor: GraphPassDescriptor): this;
    /** Compile dependencies, schedule passes and allocate/alias transient textures. */
    compile(device: GPUDevice): CompiledRenderGraph;
}
/** Immutable scheduled graph. Encode it into a command encoder, then submit externally. */
export declare class CompiledRenderGraph {
    private readonly device;
    private readonly passes;
    private readonly textures;
    private readonly ownedTextures;
    readonly passNames: readonly string[];
    readonly transientTextureCount: number;
    private disposed;
    constructor(device: GPUDevice, passes: readonly PassRecord[], textures: ReadonlyMap<number, GPUTexture>, ownedTextures: readonly GPUTexture[]);
    texture(handle: GraphTextureHandle): GPUTexture;
    /** Encode scheduled passes into an existing command encoder. */
    encode(encoder: GPUCommandEncoder): void;
    /** Destroy graph-owned transient textures. Imported textures remain caller-owned. */
    destroy(): void;
}
export {};
