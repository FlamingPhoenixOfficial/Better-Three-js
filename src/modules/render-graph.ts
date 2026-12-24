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

interface ResourceRecord {
  handle: GraphTextureHandle;
  descriptor?: GPUTextureDescriptor;
  imported?: GPUTexture;
}

interface PassRecord extends GraphPassDescriptor {
  index: number;
}

interface PhysicalSlot {
  key: string;
  lastUse: number;
  texture: GPUTexture;
}

function descriptorKey(descriptor: GPUTextureDescriptor): string {
  const compatible = { ...descriptor };
  delete compatible.label;
  return JSON.stringify(compatible);
}

/** A mutable graph description. Call compile() after declaring all resources and passes. */
export class RenderGraph {
  private nextResourceId = 1;
  private readonly resources = new Map<number, ResourceRecord>();
  private readonly passes: PassRecord[] = [];
  private readonly passNames = new Set<string>();

  /** Declare a transient texture owned and lifetime-managed by the graph. */
  createTexture(descriptor: GPUTextureDescriptor): GraphTextureHandle {
    if (!descriptor || !descriptor.format || !descriptor.size) {
      throw new TypeError('A graph texture requires a size and format.');
    }
    const handle = Object.freeze({
      id: this.nextResourceId++,
      label: descriptor.label ?? `graph-texture-${this.nextResourceId - 1}`,
    });
    this.resources.set(handle.id, { handle, descriptor: { ...descriptor } });
    return handle;
  }

  /** Import a texture owned by the caller. Imported textures are never destroyed by the graph. */
  importTexture(texture: GPUTexture, label = 'imported-texture'): GraphTextureHandle {
    if (!texture) throw new TypeError('An imported graph texture is required.');
    const handle = Object.freeze({ id: this.nextResourceId++, label });
    this.resources.set(handle.id, { handle, imported: texture });
    return handle;
  }

  /** Add a pass. Pass order is inferred from resource dependencies, not declaration order. */
  addPass(descriptor: GraphPassDescriptor): this {
    if (!descriptor || !descriptor.name?.trim()) throw new TypeError('A render graph pass needs a name.');
    if (this.passNames.has(descriptor.name)) throw new Error(`Duplicate render graph pass "${descriptor.name}".`);
    if (typeof descriptor.execute !== 'function') throw new TypeError(`Pass "${descriptor.name}" needs an execute callback.`);
    const reads = descriptor.reads ?? [];
    const writes = descriptor.writes ?? [];
    const readIds = new Set(reads.map((resource) => resource.id));
    for (const resource of [...reads, ...writes]) {
      if (!this.resources.has(resource.id)) throw new Error(`Pass "${descriptor.name}" references an unknown texture.`);
    }
    for (const resource of writes) {
      if (readIds.has(resource.id)) {
        throw new Error(`Pass "${descriptor.name}" cannot read and write the same texture; use ping-pong resources.`);
      }
    }
    this.passNames.add(descriptor.name);
    this.passes.push({ ...descriptor, index: this.passes.length });
    return this;
  }

  /** Compile dependencies, schedule passes and allocate/alias transient textures. */
  compile(device: GPUDevice): CompiledRenderGraph {
    const writers = new Map<number, number>();
    for (const pass of this.passes) {
      for (const resource of pass.writes ?? []) {
        if (writers.has(resource.id)) {
          throw new Error(`Texture "${resource.label}" has multiple writers; use a new texture handle for each graph output.`);
        }
        writers.set(resource.id, pass.index);
      }
    }

    const dependencies = this.passes.map(() => new Set<number>());
    for (const pass of this.passes) {
      for (const name of pass.after ?? []) {
        const dependency = this.passes.find((candidate) => candidate.name === name);
        if (!dependency) throw new Error(`Pass "${pass.name}" depends on unknown pass "${name}".`);
        if (dependency.index === pass.index) throw new Error(`Pass "${pass.name}" cannot depend on itself.`);
        dependencies[pass.index].add(dependency.index);
      }
      for (const resource of pass.reads ?? []) {
        const writer = writers.get(resource.id);
        const record = this.resources.get(resource.id)!;
        if (writer === undefined && !record.imported) {
          throw new Error(`Transient texture "${resource.label}" is read but never written.`);
        }
        if (writer !== undefined) {
          if (writer === pass.index) throw new Error(`Pass "${pass.name}" cannot read its own output "${resource.label}".`);
          dependencies[pass.index].add(writer);
        }
      }
    }

    const dependents = this.passes.map(() => [] as number[]);
    const indegree = dependencies.map((set) => set.size);
    for (let i = 0; i < dependencies.length; i++) {
      for (const dependency of dependencies[i]) dependents[dependency].push(i);
    }
    const ready: number[] = [];
    for (let i = 0; i < indegree.length; i++) if (indegree[i] === 0) ready.push(i);
    const order: number[] = [];
    while (ready.length) {
      ready.sort((a, b) => a - b);
      const current = ready.shift()!;
      order.push(current);
      for (const dependent of dependents[current]) {
        indegree[dependent]--;
        if (indegree[dependent] === 0) ready.push(dependent);
      }
    }
    if (order.length !== this.passes.length) {
      const cyclic = this.passes.filter((pass) => indegree[pass.index] > 0).map((pass) => pass.name);
      throw new Error(`Render graph contains a dependency cycle: ${cyclic.join(', ')}.`);
    }

    const scheduled = order.map((index) => this.passes[index]);
    const position = new Map<number, number>();
    order.forEach((passIndex, scheduleIndex) => position.set(passIndex, scheduleIndex));
    const lifetimes = new Map<number, { first: number; last: number }>();
    for (const pass of scheduled) {
      const at = position.get(pass.index)!;
      for (const resource of [...(pass.reads ?? []), ...(pass.writes ?? [])]) {
        const life = lifetimes.get(resource.id);
        if (life) life.last = at;
        else lifetimes.set(resource.id, { first: at, last: at });
      }
    }

    const textures = new Map<number, GPUTexture>();
    const slots: PhysicalSlot[] = [];
    for (const [id, life] of [...lifetimes.entries()].sort((a, b) => a[1].first - b[1].first)) {
      const record = this.resources.get(id)!;
      if (record.imported) {
        textures.set(id, record.imported);
        continue;
      }
      const descriptor = record.descriptor!;
      const key = descriptorKey(descriptor);
      let slot = slots.find((candidate) => candidate.key === key && candidate.lastUse < life.first);
      if (slot) {
        slot.lastUse = life.last;
      } else {
        const texture = device.createTexture({ ...descriptor, label: descriptor.label ?? record.handle.label });
        slot = { key, lastUse: life.last, texture };
        slots.push(slot);
      }
      textures.set(id, slot.texture);
    }

    return new CompiledRenderGraph(device, scheduled, textures, slots.map((slot) => slot.texture));
  }
}

/** Immutable scheduled graph. Encode it into a command encoder, then submit externally. */
export class CompiledRenderGraph {
  readonly passNames: readonly string[];
  readonly transientTextureCount: number;
  private disposed = false;

  constructor(
    private readonly device: GPUDevice,
    private readonly passes: readonly PassRecord[],
    private readonly textures: ReadonlyMap<number, GPUTexture>,
    private readonly ownedTextures: readonly GPUTexture[],
  ) {
    this.passNames = Object.freeze(passes.map((pass) => pass.name));
    this.transientTextureCount = ownedTextures.length;
  }

  texture(handle: GraphTextureHandle): GPUTexture {
    const texture = this.textures.get(handle.id);
    if (!texture) throw new Error(`Texture "${handle.label}" has no allocated lifetime in this graph.`);
    return texture;
  }

  /** Encode scheduled passes into an existing command encoder. */
  encode(encoder: GPUCommandEncoder): void {
    if (this.disposed) throw new Error('Cannot encode a disposed render graph.');
    for (const pass of this.passes) {
      pass.execute({
        device: this.device,
        encoder,
        texture: (handle) => this.texture(handle),
      });
    }
  }

  /** Destroy graph-owned transient textures. Imported textures remain caller-owned. */
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const texture of this.ownedTextures) texture.destroy();
  }
}
