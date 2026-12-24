import { compileWGSL, type ShaderCompileOptions } from './shaders';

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

export type MeshShaderMaterial = ShaderMaterial & { readonly meshCompatible: true };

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

function alignTo(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment;
}

function validateDescriptor(descriptor: ShaderMaterialDescriptor): void {
  if (!descriptor.code.trim()) throw new TypeError('Material WGSL source must not be empty.');
  const uniformSize = descriptor.uniformSize ?? 256;
  if (!Number.isInteger(uniformSize) || uniformSize < 16) {
    throw new RangeError('uniformSize must be an integer of at least 16 bytes.');
  }
  const used = new Set<number>([0]);
  for (const slot of [...(descriptor.textures ?? []), ...(descriptor.samplers ?? [])]) {
    if (!Number.isInteger(slot.binding) || slot.binding < 1 || slot.binding > 99) {
      throw new RangeError('Texture and sampler bindings must be integers from 1 to 99.');
    }
    if (used.has(slot.binding)) throw new Error(`Duplicate material binding ${slot.binding}.`);
    used.add(slot.binding);
  }
}

/**
 * A renderer-owned, cached WebGPU material factory. Materials use bind group 0:
 * binding 0 is a dynamic-value uniform buffer; texture and sampler slots are
 * explicitly declared by the descriptor. Geometry/render-pass ownership stays
 * with the caller, so this also works for custom render passes.
 */
export class MaterialSystem {
  readonly device: GPUDevice;
  readonly format: GPUTextureFormat;
  private readonly pipelineCache = new Map<string, Promise<{ pipeline: GPURenderPipeline; layout: GPUBindGroupLayout }>>();

  constructor(device: GPUDevice, format: GPUTextureFormat) {
    this.device = device;
    this.format = format;
  }

  /** Create a material for regular World meshes. Its pipeline uses the renderer's
   * camera layout at group 0, batch/texture layout at group 1 and material data at group 2.
   * The vertex layout must match the renderer's position/normal/UV geometry layout. */
  async createMeshMaterial(
    descriptor: ShaderMaterialDescriptor,
    cameraLayout: GPUBindGroupLayout,
    batchLayout: GPUBindGroupLayout,
    vertexBuffers: GPUVertexBufferLayout[],
  ): Promise<MeshShaderMaterial> {
    validateDescriptor(descriptor);
    const uniformSize = alignTo(descriptor.uniformSize ?? 256, 16);
    const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries: GPUBindGroupLayoutEntry[] = [{
      binding: 0, visibility, buffer: { type: 'uniform', minBindingSize: uniformSize },
    }];
    for (const slot of descriptor.textures ?? []) entries.push({
      binding: slot.binding, visibility: slot.visibility ?? GPUShaderStage.FRAGMENT,
      texture: { sampleType: slot.sampleType ?? 'float', viewDimension: slot.viewDimension ?? '2d' },
    });
    for (const slot of descriptor.samplers ?? []) entries.push({
      binding: slot.binding, visibility: slot.visibility ?? GPUShaderStage.FRAGMENT,
      sampler: { type: slot.type ?? 'filtering' },
    });
    entries.sort((a, b) => a.binding - b.binding);
    const layout = this.device.createBindGroupLayout({
      label: descriptor.label ? `${descriptor.label}-mesh-layout` : 'b3-mesh-material-layout',
      entries,
    });
    const pipelineLayout = this.device.createPipelineLayout({
      label: descriptor.label ?? 'b3-mesh-material-pipeline-layout',
      bindGroupLayouts: [cameraLayout, batchLayout, layout],
    });
    const pipeline = await this.buildPipeline(
      {
        ...descriptor,
        vertexBuffers,
        primitive: descriptor.primitive ?? { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: descriptor.depthStencil ?? { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      },
      pipelineLayout,
    );
    const uniformBuffer = this.device.createBuffer({
      label: descriptor.label ? `${descriptor.label}-uniforms` : 'b3-mesh-material-uniforms',
      size: uniformSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const resources = new Map<number, GPUBindingResource>();
    for (const slot of descriptor.textures ?? []) resources.set(slot.binding, slot.view);
    for (const slot of descriptor.samplers ?? []) resources.set(slot.binding, slot.sampler);
    return new ShaderMaterial(
      this.device, pipeline, layout, uniformBuffer, uniformSize, entries, resources,
      descriptor.label ?? 'b3-mesh-material', 2,
    ) as MeshShaderMaterial;
  }

  async create(descriptor: ShaderMaterialDescriptor): Promise<ShaderMaterial> {
    validateDescriptor(descriptor);
    const uniformSize = alignTo(descriptor.uniformSize ?? 256, 16);
    const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries: GPUBindGroupLayoutEntry[] = [{
      binding: 0,
      visibility,
      buffer: { type: 'uniform', minBindingSize: uniformSize },
    }];
    for (const slot of descriptor.textures ?? []) {
      entries.push({
        binding: slot.binding,
        visibility: slot.visibility ?? GPUShaderStage.FRAGMENT,
        texture: {
          sampleType: slot.sampleType ?? 'float',
          viewDimension: slot.viewDimension ?? '2d',
        },
      });
    }
    for (const slot of descriptor.samplers ?? []) {
      entries.push({
        binding: slot.binding,
        visibility: slot.visibility ?? GPUShaderStage.FRAGMENT,
        sampler: { type: slot.type ?? 'filtering' },
      });
    }
    entries.sort((a, b) => a.binding - b.binding);
    const key = JSON.stringify({
      code: descriptor.code,
      format: descriptor.format ?? this.format,
      vertexEntryPoint: descriptor.vertexEntryPoint ?? 'vs',
      fragmentEntryPoint: descriptor.fragmentEntryPoint ?? 'fs',
      vertexBuffers: descriptor.vertexBuffers ?? [],
      primitive: descriptor.primitive ?? { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: descriptor.depthStencil ?? null,
      blend: descriptor.blend ?? null,
      entries: entries.map((entry) => ({
        binding: entry.binding,
        visibility: entry.visibility,
        buffer: entry.buffer,
        texture: entry.texture,
        sampler: entry.sampler,
      })),
    });
    let cached = this.pipelineCache.get(key);
    if (!cached) {
      const layout = this.device.createBindGroupLayout({
        label: descriptor.label ? `${descriptor.label}-layout` : 'b3-material-layout',
        entries,
      });
      const pipelineLayout = this.device.createPipelineLayout({
        label: descriptor.label ?? 'b3-material-pipeline-layout',
        bindGroupLayouts: [layout],
      });
      cached = this.buildPipeline(descriptor, pipelineLayout).then((pipeline) => ({ pipeline, layout }));
      this.pipelineCache.set(key, cached);
      cached.catch(() => this.pipelineCache.delete(key));
    }
    const { pipeline, layout } = await cached;
    const uniformBuffer = this.device.createBuffer({
      label: descriptor.label ? `${descriptor.label}-uniforms` : 'b3-material-uniforms',
      size: uniformSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const resources = new Map<number, GPUBindingResource>();
    for (const slot of descriptor.textures ?? []) resources.set(slot.binding, slot.view);
    for (const slot of descriptor.samplers ?? []) resources.set(slot.binding, slot.sampler);
    const material = new ShaderMaterial(
      this.device, pipeline, layout, uniformBuffer, uniformSize, entries, resources,
      descriptor.label ?? 'b3-material',
    );
    return material;
  }

  private async buildPipeline(
    descriptor: ShaderMaterialDescriptor,
    layout: GPUPipelineLayout,
  ): Promise<GPURenderPipeline> {
    const module = await compileWGSL(this.device, descriptor.code, { label: descriptor.label });
    const target: GPUColorTargetState = { format: descriptor.format ?? this.format };
    if (descriptor.blend) target.blend = descriptor.blend;
    return this.device.createRenderPipelineAsync({
      label: descriptor.label ?? 'b3-shader-material',
      layout,
      vertex: {
        module,
        entryPoint: descriptor.vertexEntryPoint ?? 'vs',
        buffers: descriptor.vertexBuffers ?? [],
      },
      fragment: {
        module,
        entryPoint: descriptor.fragmentEntryPoint ?? 'fs',
        targets: [target],
      },
      primitive: descriptor.primitive ?? { topology: 'triangle-list', cullMode: 'back' },
      ...(descriptor.depthStencil ? { depthStencil: descriptor.depthStencil } : {}),
    });
  }
}

export class ShaderMaterial {
  readonly pipeline: GPURenderPipeline;
  readonly uniformBuffer: GPUBuffer;
  private _bindGroup!: GPUBindGroup;
  get bindGroup(): GPUBindGroup { return this._bindGroup; }
  readonly label: string;
  readonly uniformSize: number;
  readonly meshCompatible: boolean;
  private readonly device: GPUDevice;
  private readonly layout: GPUBindGroupLayout;
  private readonly entries: GPUBindGroupLayoutEntry[];
  private readonly resources: Map<number, GPUBindingResource>;
  private readonly bindGroupIndex: number;

  constructor(
    device: GPUDevice,
    pipeline: GPURenderPipeline,
    layout: GPUBindGroupLayout,
    uniformBuffer: GPUBuffer,
    uniformSize: number,
    entries: GPUBindGroupLayoutEntry[],
    resources: Map<number, GPUBindingResource>,
    label: string,
    bindGroupIndex = 0,
  ) {
    this.device = device;
    this.pipeline = pipeline;
    this.layout = layout;
    this.uniformBuffer = uniformBuffer;
    this.uniformSize = uniformSize;
    this.entries = entries;
    this.resources = resources;
    this.label = label;
    this.bindGroupIndex = bindGroupIndex;
    this.meshCompatible = bindGroupIndex === 2;
    this._bindGroup = this.createBindGroup();
  }

  /** Bind this material's cached pipeline and resource group to an active render pass. */
  bind(pass: GPURenderPassEncoder): void {
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(this.bindGroupIndex, this.bindGroup);
  }

  /** Bind the stable pipeline, camera and material state for a run of compatible mesh batches. */
  bindMeshState(pass: GPURenderPassEncoder, cameraBind: GPUBindGroup): void {
    if (this.bindGroupIndex !== 2) throw new Error('This material was not created for World mesh rendering.');
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, cameraBind);
    pass.setBindGroup(2, this.bindGroup);
  }

  /** Bind only the per-batch instance/texture group. */
  bindMeshBatch(pass: GPURenderPassEncoder, batchBind: GPUBindGroup): void {
    if (this.bindGroupIndex !== 2) throw new Error('This material was not created for World mesh rendering.');
    pass.setBindGroup(1, batchBind);
  }

  /** Bind all mesh state for callers that are not batching adjacent compatible draws. */
  bindMesh(pass: GPURenderPassEncoder, cameraBind: GPUBindGroup, batchBind: GPUBindGroup): void {
    this.bindMeshState(pass, cameraBind);
    this.bindMeshBatch(pass, batchBind);
  }

  /** Upload packed WGSL-compatible uniform bytes to binding 0. */
  setUniforms(data: ArrayBuffer | ArrayBufferView, byteOffset = 0): void {
    const source = data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (!Number.isInteger(byteOffset) || byteOffset < 0 || byteOffset % 4 !== 0) {
      throw new RangeError('Uniform byteOffset must be a non-negative multiple of 4.');
    }
    if (byteOffset + source.byteLength > this.uniformSize) {
      throw new RangeError(`Uniform upload exceeds the ${this.uniformSize}-byte material buffer.`);
    }
    if (source.byteLength % 4 !== 0) throw new RangeError('Uniform uploads must be a multiple of 4 bytes.');
    this.device.queue.writeBuffer(this.uniformBuffer, byteOffset, source);
  }

  /** Replace a texture view or sampler and rebuild this material's bind group. */
  setResource(binding: number, resource: GPUBindingResource): void {
    if (!this.entries.some((entry) => entry.binding === binding && binding !== 0)) {
      throw new RangeError(`Material binding ${binding} is not a texture or sampler slot.`);
    }
    this.resources.set(binding, resource);
    this._bindGroup = this.createBindGroup();
  }

  private createBindGroup(): GPUBindGroup {
    const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: { buffer: this.uniformBuffer, size: this.uniformSize } }];
    for (const entry of this.entries) {
      if (entry.binding === 0) continue;
      const resource = this.resources.get(entry.binding);
      if (!resource) throw new Error(`Missing material resource for binding ${entry.binding}.`);
      entries.push({ binding: entry.binding, resource });
    }
    return this.device.createBindGroup({ label: this.label, layout: this.layout, entries });
  }
}
