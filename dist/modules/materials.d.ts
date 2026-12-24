import { type ShaderCompileOptions } from './shaders';
export interface MaterialTextureSlot {
    binding: number;
    view: GPUTextureView;
    visibility?: GPUShaderStageFlags;
    sampleType?: GPUTextureSampleType;
    viewDimension?: GPUTextureViewDimension;
}
export interface MaterialSamplerSlot {
    binding: number;
    sampler: GPUSampler;
    visibility?: GPUShaderStageFlags;
    type?: GPUSamplerBindingType;
}
export type MeshShaderMaterial = ShaderMaterial & {
    readonly meshCompatible: true;
};
export interface ShaderMaterialDescriptor extends ShaderCompileOptions {
    code: string;
    format?: GPUTextureFormat;
    vertexEntryPoint?: string;
    fragmentEntryPoint?: string;
    vertexBuffers?: GPUVertexBufferLayout[];
    primitive?: GPUPrimitiveState;
    depthStencil?: GPUDepthStencilState;
    blend?: GPUBlendState;
    uniformSize?: number;
    textures?: MaterialTextureSlot[];
    samplers?: MaterialSamplerSlot[];
}
/**
 * A renderer-owned, cached WebGPU material factory. Materials use bind group 0:
 * binding 0 is a dynamic-value uniform buffer; texture and sampler slots are
 * explicitly declared by the descriptor. Geometry/render-pass ownership stays
 * with the caller, so this also works for custom render passes.
 */
export declare class MaterialSystem {
    readonly device: GPUDevice;
    readonly format: GPUTextureFormat;
    private readonly pipelineCache;
    constructor(device: GPUDevice, format: GPUTextureFormat);
    /** Create a material for regular World meshes. Its pipeline uses the renderer's
     * camera layout at group 0, batch/texture layout at group 1 and material data at group 2.
     * The vertex layout must match the renderer's position/normal/UV geometry layout. */
    createMeshMaterial(descriptor: ShaderMaterialDescriptor, cameraLayout: GPUBindGroupLayout, batchLayout: GPUBindGroupLayout, vertexBuffers: GPUVertexBufferLayout[]): Promise<MeshShaderMaterial>;
    create(descriptor: ShaderMaterialDescriptor): Promise<ShaderMaterial>;
    private buildPipeline;
}
export declare class ShaderMaterial {
    readonly pipeline: GPURenderPipeline;
    readonly uniformBuffer: GPUBuffer;
    private _bindGroup;
    get bindGroup(): GPUBindGroup;
    readonly label: string;
    readonly uniformSize: number;
    readonly meshCompatible: boolean;
    private readonly device;
    private readonly layout;
    private readonly entries;
    private readonly resources;
    private readonly bindGroupIndex;
    constructor(device: GPUDevice, pipeline: GPURenderPipeline, layout: GPUBindGroupLayout, uniformBuffer: GPUBuffer, uniformSize: number, entries: GPUBindGroupLayoutEntry[], resources: Map<number, GPUBindingResource>, label: string, bindGroupIndex?: number);
    /** Bind this material's cached pipeline and resource group to an active render pass. */
    bind(pass: GPURenderPassEncoder): void;
    /** Bind the stable pipeline, camera and material state for a run of compatible mesh batches. */
    bindMeshState(pass: GPURenderPassEncoder, cameraBind: GPUBindGroup): void;
    /** Bind only the per-batch instance/texture group. */
    bindMeshBatch(pass: GPURenderPassEncoder, batchBind: GPUBindGroup): void;
    /** Bind all mesh state for callers that are not batching adjacent compatible draws. */
    bindMesh(pass: GPURenderPassEncoder, cameraBind: GPUBindGroup, batchBind: GPUBindGroup): void;
    /** Upload packed WGSL-compatible uniform bytes to binding 0. */
    setUniforms(data: ArrayBuffer | ArrayBufferView, byteOffset?: number): void;
    /** Replace a texture view or sampler and rebuild this material's bind group. */
    setResource(binding: number, resource: GPUBindingResource): void;
    private createBindGroup;
}
