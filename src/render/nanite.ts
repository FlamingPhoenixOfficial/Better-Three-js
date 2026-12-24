// Nanite-style virtual geometry: a high-detail mesh is split into small
// triangle clusters and cheaper LOD levels. Each frame a compute shader culls
// clusters against the camera and picks one LOD level by screen-space error,
// then one indirect draw paints every visible cluster. All geometry lives in
// storage buffers, so no vertex or index buffers are bound.

import { geometryOf, type GeometryData, type MeshDef } from '../meshes';
import { toRgba } from '../core/color';
import { quatFromEuler, writeInstanceMatrix, type Vec3 } from '../core/math';
import type { Color } from '../types';

const CLUSTER_WORDS = 12;
const CLUSTER_BYTES = CLUSTER_WORDS * 4;
const VERTEX_FLOATS = 8;
const PARAM_FLOATS = 32;
const PARAM_BYTES = PARAM_FLOATS * 4;
const WORKGROUP = 64;
const MAX_LEVELS = 6;
const MAX_CELLS = 64;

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

interface LevelMesh {
  vertices: Float32Array;
  indices: Uint32Array;
}

interface SimplifyResult extends LevelMesh {
  /** Per-vertex upper bound on the distance from the full-detail position, in world units. */
  bound: Float32Array;
}

interface Bounds {
  cx: number;
  cy: number;
  cz: number;
  extent: number;
}

function meshBounds(vertices: Float32Array): Bounds {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < vertices.length; i += VERTEX_FLOATS) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    extent: Math.max(maxX - minX, maxY - minY, maxZ - minZ) * 0.5 || 0.5,
  };
}

/**
 * Vertex clustering simplification: snap vertices to a grid and drop flat triangles.
 * Vertices weld only with vertices they share a triangle edge with inside the
 * same grid cell. Duplicated vertices at UV seams or hard edges never share a
 * triangle, so their separate normals and UVs survive simplification.
 */
function simplify(src: LevelMesh, srcBound: Float32Array, cells: number, bounds: Bounds): SimplifyResult {
  const { cx, cy, cz, extent } = bounds;
  const count = src.vertices.length / VERTEX_FLOATS;
  const cellKey = new Int32Array(count);
  for (let v = 0; v < count; v++) {
    const o = v * VERTEX_FLOATS;
    let ix = Math.floor((((src.vertices[o] - cx) / (2 * extent)) + 0.5) * cells);
    let iy = Math.floor((((src.vertices[o + 1] - cy) / (2 * extent)) + 0.5) * cells);
    let iz = Math.floor((((src.vertices[o + 2] - cz) / (2 * extent)) + 0.5) * cells);
    if (ix < 0) ix = 0; else if (ix >= cells) ix = cells - 1;
    if (iy < 0) iy = 0; else if (iy >= cells) iy = cells - 1;
    if (iz < 0) iz = 0; else if (iz >= cells) iz = cells - 1;
    cellKey[v] = (iz * cells + iy) * cells + ix;
  }
  // Union-find over triangle edges that fall inside one grid cell.
  const parent = new Int32Array(count).fill(-1);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== -1) r = parent[r];
    while (parent[x] !== -1 && parent[x] !== r) {
      const next = parent[x];
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    // Keep the lower index as root so the output is deterministic.
    if (ra < rb) parent[rb] = ra; else parent[ra] = rb;
  };
  const tris = src.indices.length / 3;
  for (let t = 0; t < tris; t++) {
    const a = src.indices[t * 3];
    const b = src.indices[t * 3 + 1];
    const c = src.indices[t * 3 + 2];
    if (cellKey[a] === cellKey[b]) union(a, b);
    if (cellKey[b] === cellKey[c]) union(b, c);
    if (cellKey[a] === cellKey[c]) union(a, c);
  }
  // Average position, normal and uv per welded group.
  const rootToNew = new Int32Array(count).fill(-1);
  const acc: number[] = []; // 8 sums + 1 count per new vertex
  for (let v = 0; v < count; v++) {
    const root = find(v);
    let n = rootToNew[root];
    if (n === -1) {
      n = acc.length / 9;
      rootToNew[root] = n;
      for (let k = 0; k < 9; k++) acc.push(0);
    }
    const o = v * VERTEX_FLOATS;
    const a = n * 9;
    acc[a] += src.vertices[o]; acc[a + 1] += src.vertices[o + 1]; acc[a + 2] += src.vertices[o + 2];
    acc[a + 3] += src.vertices[o + 3]; acc[a + 4] += src.vertices[o + 4]; acc[a + 5] += src.vertices[o + 5];
    acc[a + 6] += src.vertices[o + 6]; acc[a + 7] += src.vertices[o + 7];
    acc[a + 8] += 1;
  }
  const oldToNew = new Int32Array(count);
  for (let v = 0; v < count; v++) oldToNew[v] = rootToNew[find(v)];
  const newCount = acc.length / 9;
  const vertices = new Float32Array(newCount * VERTEX_FLOATS);
  for (let n = 0; n < newCount; n++) {
    const a = n * 9;
    const inv = 1 / acc[a + 8];
    const o = n * VERTEX_FLOATS;
    vertices[o] = acc[a] * inv;
    vertices[o + 1] = acc[a + 1] * inv;
    vertices[o + 2] = acc[a + 2] * inv;
    let nx = acc[a + 3], ny = acc[a + 4], nz = acc[a + 5];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    vertices[o + 3] = nx; vertices[o + 4] = ny; vertices[o + 5] = nz;
    vertices[o + 6] = acc[a + 6] * inv;
    vertices[o + 7] = acc[a + 7] * inv;
  }
  // Per-vertex error bound: the old bound of each welded vertex plus the
  // distance it moved this step. This tracks error to the full-detail mesh
  // without adding the worst-case step of one region to every other region.
  const bound = new Float32Array(newCount);
  for (let v = 0; v < count; v++) {
    const n = oldToNew[v];
    const so = v * VERTEX_FLOATS;
    const no = n * VERTEX_FLOATS;
    const d = Math.hypot(
      src.vertices[so] - vertices[no],
      src.vertices[so + 1] - vertices[no + 1],
      src.vertices[so + 2] - vertices[no + 2],
    );
    const b = srcBound[v] + d;
    if (b > bound[n]) bound[n] = b;
  }
  const indices: number[] = [];
  for (let t = 0; t < tris; t++) {
    const a = oldToNew[src.indices[t * 3]];
    const b = oldToNew[src.indices[t * 3 + 1]];
    const c = oldToNew[src.indices[t * 3 + 2]];
    if (a === b || b === c || a === c) continue;
    indices.push(a, b, c);
  }
  return { vertices, indices: Uint32Array.from(indices), bound };
}

function morton3(x: number, y: number, z: number): number {
  let m = 0;
  for (let bit = 0; bit < 4; bit++) {
    m |= ((x >> bit) & 1) << (bit * 3);
    m |= ((y >> bit) & 1) << (bit * 3 + 1);
    m |= ((z >> bit) & 1) << (bit * 3 + 2);
  }
  return m;
}

/**
 * Split a mesh into clusters and build a chain of simplified LOD levels.
 * Pure CPU work: useful for tests and for pre-baking geometry caches.
 */
export function buildNaniteMesh(geometry: GeometryData, options: NaniteBuildOptions = {}): NaniteMeshData {
  const rawClusterSize = Math.floor(options.clusterSize ?? 64);
  if (!Number.isFinite(rawClusterSize) || rawClusterSize < 8 || rawClusterSize > 256) {
    throw new RangeError('Nanite clusterSize must be between 8 and 256.');
  }
  const clusterSize = rawClusterSize;
  const levels = Math.max(1, Math.min(MAX_LEVELS, Math.floor(options.levels ?? 4)));
  const ratio = Math.max(0.1, Math.min(0.9, options.ratio ?? 0.5));
  const vertices = geometry.vertices;
  const indices = geometry.indices;
  if (vertices.length < VERTEX_FLOATS * 3 || vertices.length % VERTEX_FLOATS !== 0) {
    throw new Error('Nanite geometry needs interleaved vertices (8 floats each).');
  }
  if (indices.length < 3 || indices.length % 3 !== 0) {
    throw new Error('Nanite geometry needs triangle indices (a multiple of 3).');
  }
  const vertexCount = vertices.length / VERTEX_FLOATS;
  for (let i = 0; i < indices.length; i++) {
    if (indices[i] >= vertexCount) {
      throw new RangeError('Nanite geometry index is out of range.');
    }
  }

  const bounds = meshBounds(vertices);
  const sourceTris = indices.length / 3;

  // Build the LOD chain: level 0 is the full mesh, each next level is coarser.
  // Cells are binary-searched for the triangle count closest to the target, so
  // levels shrink and their errors grow at an even pace.
  const levelMeshes: LevelMesh[] = [{ vertices, indices }];
  const levelBounds: Float32Array[] = [new Float32Array(vertexCount)];
  const levelErrors: number[] = [0];
  for (let l = 1; l < levels; l++) {
    const prev = levelMeshes[l - 1];
    const prevBound = levelBounds[l - 1];
    const prevTris = prev.indices.length / 3;
    if (prevTris <= 8) break;
    const target = Math.max(4, Math.floor(prevTris * ratio));
    let best: SimplifyResult | null = null;
    let bestScore = Infinity;
    let lo = 2, hi = MAX_CELLS;
    while (lo <= hi) {
      const cells = Math.floor((lo + hi) / 2);
      const m = simplify(prev, prevBound, cells, bounds);
      const t = m.indices.length / 3;
      if (t > 4 && t < prevTris) {
        const score = Math.abs(Math.log(t / target));
        if (score < bestScore) { best = m; bestScore = score; }
      }
      if (t > target) hi = cells - 1;
      else if (t < target) lo = cells + 1;
      else break;
    }
    if (!best) break;
    let err = 0;
    for (let i = 0; i < best.bound.length; i++) if (best.bound[i] > err) err = best.bound[i];
    levelMeshes.push(best);
    levelBounds.push(best.bound);
    levelErrors.push(err);
  }

  const outVertices: number[] = [];
  const outIndices: number[] = [];
  const outClusters: number[] = [];
  const lodTriangles = new Uint32Array(levelMeshes.length);
  const grid = 16;

  for (let l = 0; l < levelMeshes.length; l++) {
    const mesh = levelMeshes[l];
    const tris = mesh.indices.length / 3;
    lodTriangles[l] = tris;
    // Sort triangles by a coarse spatial key so each cluster sits in one area.
    const keys = new Uint32Array(tris);
    const cent = new Float32Array(tris * 3);
    for (let t = 0; t < tris; t++) {
      const a = mesh.indices[t * 3] * VERTEX_FLOATS;
      const b = mesh.indices[t * 3 + 1] * VERTEX_FLOATS;
      const c = mesh.indices[t * 3 + 2] * VERTEX_FLOATS;
      const x = (mesh.vertices[a] + mesh.vertices[b] + mesh.vertices[c]) / 3;
      const y = (mesh.vertices[a + 1] + mesh.vertices[b + 1] + mesh.vertices[c + 1]) / 3;
      const z = (mesh.vertices[a + 2] + mesh.vertices[b + 2] + mesh.vertices[c + 2]) / 3;
      cent[t * 3] = x; cent[t * 3 + 1] = y; cent[t * 3 + 2] = z;
      const cell = (v: number, center: number): number => {
        const q = Math.floor(((v - center) / (2 * bounds.extent) + 0.5) * grid);
        return q < 0 ? 0 : q >= grid ? grid - 1 : q;
      };
      keys[t] = morton3(cell(x, bounds.cx), cell(y, bounds.cy), cell(z, bounds.cz));
    }
    const order = Array.from({ length: tris }, (_, i) => i);
    order.sort((a, b) => keys[a] - keys[b] || a - b);

    for (let start = 0; start < tris; start += clusterSize) {
      const end = Math.min(start + clusterSize, tris);
      const local = new Map<number, number>();
      const indexOffset = outIndices.length;
      let cxSum = 0, cySum = 0, czSum = 0;
      for (let k = start; k < end; k++) {
        const t = order[k];
        cxSum += cent[t * 3]; cySum += cent[t * 3 + 1]; czSum += cent[t * 3 + 2];
        for (let j = 0; j < 3; j++) {
          const oldIndex = mesh.indices[t * 3 + j];
          let global = local.get(oldIndex);
          if (global === undefined) {
            global = outVertices.length / VERTEX_FLOATS;
            local.set(oldIndex, global);
            const o = oldIndex * VERTEX_FLOATS;
            for (let f = 0; f < VERTEX_FLOATS; f++) outVertices.push(mesh.vertices[o + f]);
          }
          outIndices.push(global);
        }
      }
      const n = end - start;
      const cx = cxSum / n, cy = cySum / n, cz = czSum / n;
      let radius = 0;
      for (const global of local.values()) {
        const o = global * VERTEX_FLOATS;
        const dx = outVertices[o] - cx;
        const dy = outVertices[o + 1] - cy;
        const dz = outVertices[o + 2] - cz;
        const d = Math.hypot(dx, dy, dz);
        if (d > radius) radius = d;
      }
      outClusters.push(
        cx, cy, cz, radius,
        levelErrors[l],
        indexOffset, outIndices.length - indexOffset, l,
        0, 0, 0, 0,
      );
    }
  }

  // Float fields go in as f32 values; index/level fields go in as raw u32 bits.
  const clusterBuffer = new ArrayBuffer(outClusters.length * 4);
  const clusterF32 = new Float32Array(clusterBuffer);
  const clusterU32 = new Uint32Array(clusterBuffer);
  for (let c = 0; c < outClusters.length; c += CLUSTER_WORDS) {
    for (let k = 0; k < 5; k++) clusterF32[c + k] = outClusters[c + k];
    for (let k = 5; k < 8; k++) clusterU32[c + k] = outClusters[c + k];
  }
  const clusters = new Float32Array(clusterBuffer);

  const lodErrors = new Float32Array(8);
  for (let i = 0; i < levelErrors.length; i++) lodErrors[i] = levelErrors[i];

  return {
    vertices: Float32Array.from(outVertices),
    indices: Uint32Array.from(outIndices),
    clusters,
    lodErrors,
    clusterCount: outClusters.length / CLUSTER_WORDS,
    lodCount: levelMeshes.length,
    clusterSize,
    triangles: sourceTris,
    lodTriangles,
    radius: geometry.radius,
  };
}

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

export class Nanite {
  /** Source triangle count (full detail). */
  readonly triangles: number;
  /** Total clusters across all LOD levels. */
  readonly clusterCount: number;
  readonly lodCount: number;
  readonly lodTriangles: Uint32Array;
  readonly clusterSize: number;
  /** Bounding radius of the source mesh.  */
  readonly radius: number;
  visible = true;
  /** Screen-space error in pixels where a coarser LOD takes over. */
  errorThreshold = 2;
  /** Color each cluster by its chosen LOD level (green = full detail, then yellow, orange, red, magenta, blue). */
  debugLod = false;
  private disposed = false;

  private readonly queue: GPUQueue;
  private readonly host: NaniteHost;
  private readonly cullPipeline: GPUComputePipeline;
  private readonly drawPipeline: GPURenderPipeline;
  private readonly shadowPipeline: GPURenderPipeline;
  private readonly cullCameraBind: GPUBindGroup;
  private readonly drawCameraBind: GPUBindGroup;
  private readonly shadowCameraBind: GPUBindGroup;
  private readonly screenScale: () => number;
  private scaleX = 1;
  private scaleY = 1;
  private scaleZ = 1;
  private at: Vec3 = [0, 0, 0];
  private rot: Vec3 = [0, 0, 0];
  private color: [number, number, number, number] = [1, 1, 1, 1];
  private readonly lodErrors: Float32Array;
  private readonly verticesBuffer: GPUBuffer;
  private readonly indicesBuffer: GPUBuffer;
  private readonly clustersBuffer: GPUBuffer;
  private readonly visibleBuffer: GPUBuffer;
  private readonly argsBuffer: GPUBuffer;
  private readonly paramsBuffer: GPUBuffer;
  private readonly cullBind: GPUBindGroup;
  private readonly drawBind: GPUBindGroup;
  private readonly paramsData = new ArrayBuffer(PARAM_BYTES);
  private readonly paramsF32 = new Float32Array(this.paramsData);
  private readonly paramsU32 = new Uint32Array(this.paramsData);
  private readonly argsReset = new Uint32Array(5);

  constructor(host: NaniteHost, mesh: MeshDef, options: NaniteOptions = {}) {
    const data = buildNaniteMesh(geometryOf(mesh), options);
    this.triangles = data.triangles;
    this.clusterCount = data.clusterCount;
    this.lodCount = data.lodCount;
    this.lodTriangles = data.lodTriangles;
    this.clusterSize = data.clusterSize;
    this.radius = data.radius;
    this.lodErrors = data.lodErrors;
    const device = host.device;
    this.queue = device.queue;
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.verticesBuffer = device.createBuffer({ label: 'nanite-vertices', size: data.vertices.byteLength, usage });
    this.indicesBuffer = device.createBuffer({ label: 'nanite-indices', size: data.indices.byteLength, usage });
    this.clustersBuffer = device.createBuffer({ label: 'nanite-clusters', size: data.clusterCount * CLUSTER_BYTES, usage });
    this.visibleBuffer = device.createBuffer({ label: 'nanite-visible', size: data.clusterCount * 4, usage });
    this.argsBuffer = device.createBuffer({
      label: 'nanite-args',
      size: 20,
      usage: usage | GPUBufferUsage.INDIRECT,
    });
    this.paramsBuffer = device.createBuffer({
      label: 'nanite-params',
      size: PARAM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const queue = device.queue;
    queue.writeBuffer(this.verticesBuffer, 0, data.vertices);
    queue.writeBuffer(this.indicesBuffer, 0, data.indices);
    queue.writeBuffer(this.clustersBuffer, 0, data.clusters);
    this.cullPipeline = host.cullPipeline;
    this.drawPipeline = host.drawPipeline;
    this.shadowPipeline = host.shadowPipeline;
    this.cullCameraBind = host.cullCameraBind;
    this.drawCameraBind = host.drawCameraBind;
    this.shadowCameraBind = host.shadowCameraBind;
    this.screenScale = host.screenScale;
    this.host = host;
    this.cullBind = device.createBindGroup({
      layout: host.cullLayout,
      entries: [
        { binding: 0, resource: { buffer: this.paramsBuffer } },
        { binding: 1, resource: { buffer: this.clustersBuffer } },
        { binding: 2, resource: { buffer: this.visibleBuffer } },
        { binding: 3, resource: { buffer: this.argsBuffer } },
      ],
    });
    this.drawBind = device.createBindGroup({
      layout: host.drawLayout,
      entries: [
        { binding: 0, resource: { buffer: this.clustersBuffer } },
        { binding: 1, resource: { buffer: this.verticesBuffer } },
        { binding: 2, resource: { buffer: this.indicesBuffer } },
        { binding: 3, resource: { buffer: this.visibleBuffer } },
        { binding: 4, resource: { buffer: this.paramsBuffer } },
      ],
    });
    this.apply(options);
    this.paramsU32[18] = data.clusterCount;
    this.paramsU32[19] = data.lodCount;
    for (let i = 0; i < 8; i++) this.paramsF32[20 + i] = this.lodErrors[i];
    this.argsReset[0] = data.clusterSize * 3;
  }

  /** Change position, rotation, scale, color, error threshold or visibility. */
  set(options: Omit<NaniteOptions, keyof NaniteBuildOptions>): void {
    if (this.disposed) return;
    this.apply(options);
  }

  /** Cull clusters and pick LOD levels on the GPU. Called before the main render pass. */
  simulate(encoder: GPUCommandEncoder): void {
    if (this.disposed || !this.visible) return;
    const f = this.paramsF32;
    const q = quatFromEuler(this.rot[0], this.rot[1], this.rot[2]);
    writeInstanceMatrix(f, 0, this.at[0], this.at[1], this.at[2], q[0], q[1], q[2], q[3], this.scaleX, this.scaleY, this.scaleZ);
    f[12] = this.color[0]; f[13] = this.color[1]; f[14] = this.color[2]; f[15] = this.color[3];
    f[16] = this.screenScale();
    f[17] = this.errorThreshold;
    this.paramsU32[18] = this.clusterCount;
    this.paramsU32[19] = this.lodCount;
    f[28] = this.debugLod ? 1 : 0;
    const queue = this.queue;
    queue.writeBuffer(this.paramsBuffer, 0, this.paramsData);
    queue.writeBuffer(this.argsBuffer, 0, this.argsReset);
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.cullPipeline);
    pass.setBindGroup(0, this.cullCameraBind);
    pass.setBindGroup(1, this.cullBind);
    pass.dispatchWorkgroups(Math.ceil(this.clusterCount / WORKGROUP));
    pass.end();
  }

  /** Draw every visible cluster with one indirect call. Called inside the main render pass. */
  draw(pass: GPURenderPassEncoder): boolean {
    if (this.disposed || !this.visible) return false;
    pass.setPipeline(this.drawPipeline);
    pass.setBindGroup(0, this.drawCameraBind);
    pass.setBindGroup(1, this.drawBind);
    pass.drawIndirect(this.argsBuffer, 0);
    return true;
  }

  /** Draw visible clusters into the shadow map. Called inside the shadow render pass. */
  drawShadow(pass: GPURenderPassEncoder): boolean {
    if (this.disposed || !this.visible) return false;
    pass.setPipeline(this.shadowPipeline);
    pass.setBindGroup(0, this.shadowCameraBind);
    pass.setBindGroup(1, this.drawBind);
    pass.drawIndirect(this.argsBuffer, 0);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.visible = false;
    this.host.remove(this);
    this.verticesBuffer.destroy();
    this.indicesBuffer.destroy();
    this.clustersBuffer.destroy();
    this.visibleBuffer.destroy();
    this.argsBuffer.destroy();
    this.paramsBuffer.destroy();
  }

  private apply(options: Omit<NaniteOptions, keyof NaniteBuildOptions>): void {
    if (options.color !== undefined) this.color = toRgba(options.color);
    if (options.at) this.at = [options.at[0], options.at[1], options.at[2]];
    if (options.rot) this.rot = [options.rot[0], options.rot[1], options.rot[2]];
    if (options.scale !== undefined) {
      if (typeof options.scale === 'number') {
        const s = options.scale;
        this.scaleX = s; this.scaleY = s; this.scaleZ = s;
      } else {
        this.scaleX = options.scale[0];
        this.scaleY = options.scale[1];
        this.scaleZ = options.scale[2];
      }
    }
    if (options.errorThreshold !== undefined) {
      this.errorThreshold = Math.max(0.01, options.errorThreshold);
    }
    if (options.visible !== undefined) this.visible = !!options.visible;
    if (options.debugLod !== undefined) this.debugLod = !!options.debugLod;
  }
}
