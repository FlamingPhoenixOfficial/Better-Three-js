// The scene: entities stored in flat typed arrays (data-oriented, fast),
// with a parent/child transform tree and batches for GPU-driven drawing.

import { INSTANCE_FLOATS, type Batch, type Renderer } from '../render/renderer';
import { quatFromEuler, quatMul, quatRotate, writeInstanceMatrix, type Quat, type Vec3 } from './math';
import { toRgba } from './color';
import type { MeshDef } from '../meshes';
import type { Color, Model, Texture } from '../types';
import type { MeshShaderMaterial } from '../modules/materials';

export type Entity = number;
export type Spawnable = MeshDef | Model;

export interface SpawnOptions {
  at?: Vec3;
  /** Euler angles in radians [x, y, z]. */
  rot?: Vec3;
  scale?: number | Vec3;
  color?: Color;
  texture?: Texture;
  /** Optional renderer mesh material. Entities sharing mesh, texture and material are instanced together. */
  material?: MeshShaderMaterial | null;
  visible?: boolean;
  parent?: Entity;
}

const INITIAL_CAPACITY = 256;

function resized<T extends Float32Array | Int32Array | Uint8Array>(old: T, size: number, make: (n: number) => T): T {
  const next = make(size);
  next.set(old.subarray(0, Math.min(old.length, size)));
  return next;
}

export class World {
  dirty = true;
  private cap = 0;
  private next = 0;
  private live = 0;
  private free: number[] = [];

  private px = new Float32Array(0);
  private py = new Float32Array(0);
  private pz = new Float32Array(0);
  private qx = new Float32Array(0);
  private qy = new Float32Array(0);
  private qz = new Float32Array(0);
  private qw = new Float32Array(0);
  private sx = new Float32Array(0);
  private sy = new Float32Array(0);
  private sz = new Float32Array(0);
  private cr = new Float32Array(0);
  private cg = new Float32Array(0);
  private cb = new Float32Array(0);
  private ca = new Float32Array(0);
  private parent = new Int32Array(0);
  private visible = new Uint8Array(0);
  private alive = new Uint8Array(0);
  private batchId = new Int32Array(0);
  private slot = new Int32Array(0);
  // World-space results, filled by sync().
  private wx = new Float32Array(0);
  private wy = new Float32Array(0);
  private wz = new Float32Array(0);
  private wq = new Float32Array(0);
  private ws = new Float32Array(0);
  // 0 = not resolved, 1 = resolving (parent chain), 2 = resolved. Used by sync().
  private state = new Uint8Array(0);

  constructor(private readonly renderer: Renderer) {
    this.setCapacity(INITIAL_CAPACITY);
  }

  /** Number of live entities. */
  get count(): number {
    return this.live;
  }

  get batches(): Batch[] {
    return this.renderer.batches;
  }

  /**
   * Add an object. Pass a mesh (Cube, Sphere, Plane, createMesh) or a loaded model.
   * Pass null for an invisible object (a transform or a camera target).
   */
  spawn(mesh?: Spawnable | null, opts: SpawnOptions = {}): Entity {
    let id: number;
    if (this.free.length > 0) {
      id = this.free.pop()!;
    } else {
      id = this.next++;
      if (id >= this.cap) this.setCapacity(this.cap * 2);
    }
    this.resetEntity(id);
    this.alive[id] = 1;
    this.live++;

    let def: MeshDef | undefined;
    let defaultColor: Color | undefined;
    let texture: Texture | undefined;
    if (mesh) {
      if ('mesh' in mesh) {
        def = mesh.mesh;
        defaultColor = mesh.color;
        texture = mesh.texture;
      } else {
        def = mesh;
      }
    }
    if (texture === undefined && opts.texture !== undefined) texture = opts.texture;
    if (def) {
      const batch = this.renderer.batchFor(def, texture, opts.material ?? undefined);
      this.batchId[id] = batch.idx;
      this.slot[id] = batch.entities.length;
      batch.entities.push(id);
    }
    this.applyOptions(id, opts, defaultColor);
    this.dirty = true;
    return id;
  }

  /** Change one or more properties of an entity. */
  set(id: Entity, opts: SpawnOptions): void {
    if (!this.alive[id]) return;
    if (opts.material !== undefined && this.batchId[id] >= 0) {
      const oldBatch = this.renderer.batches[this.batchId[id]];
      const nextMaterial = opts.material ?? undefined;
      if (oldBatch.material !== (nextMaterial ?? null)) {
        const oldSlot = this.slot[id];
        const moved = oldBatch.entities.pop()!;
        if (moved !== id) {
          oldBatch.entities[oldSlot] = moved;
          this.slot[moved] = oldSlot;
        }
        const nextBatch = this.renderer.batchFor(oldBatch.mesh, oldBatch.texture, nextMaterial);
        this.batchId[id] = nextBatch.idx;
        this.slot[id] = nextBatch.entities.length;
        nextBatch.entities.push(id);
      }
    }
    this.applyOptions(id, opts, undefined);
    this.dirty = true;
  }

  move(id: Entity, dx: number, dy: number, dz: number): void {
    if (!this.alive[id]) return;
    this.px[id] += dx;
    this.py[id] += dy;
    this.pz[id] += dz;
    this.dirty = true;
  }

  /** Turn an entity around the world Y axis (yaw), with optional pitch and roll, in radians. */
  turn(id: Entity, yaw: number, pitch = 0, roll = 0): void {
    if (!this.alive[id]) return;
    const q: Quat = quatMul(quatFromEuler(pitch, yaw, roll), [this.qx[id], this.qy[id], this.qz[id], this.qw[id]]);
    this.qx[id] = q[0];
    this.qy[id] = q[1];
    this.qz[id] = q[2];
    this.qw[id] = q[3];
    this.dirty = true;
  }

  /** Local position (relative to the parent; world position for top-level objects). */
  positionOf(id: Entity): Vec3 {
    return [this.px[id], this.py[id], this.pz[id]];
  }

  /** World position, after the last sync. */
  worldPositionOf(id: Entity): Vec3 {
    return [this.wx[id], this.wy[id], this.wz[id]];
  }

  destroy(id: Entity): void {
    if (!this.alive[id]) return;
    const b = this.batchId[id];
    if (b >= 0) {
      const batch = this.renderer.batches[b];
      const s = this.slot[id];
      const last = batch.entities.pop()!;
      if (last !== id) {
        batch.entities[s] = last;
        this.slot[last] = s;
      }
    }
    this.alive[id] = 0;
    this.live--;
    this.batchId[id] = -1;
    this.slot[id] = -1;
    for (let i = 0; i < this.next; i++) {
      if (this.alive[i] && this.parent[i] === id) this.parent[i] = -1;
    }
    this.free.push(id);
    this.dirty = true;
  }

  /** Remove every entity. */
  clear(): void {
    for (const batch of this.renderer.batches) batch.entities.length = 0;
    this.alive.fill(0);
    this.batchId.fill(-1);
    this.slot.fill(-1);
    this.live = 0;
    this.next = 0;
    this.free = [];
    this.dirty = true;
  }

  /** Copy updated transforms and colors to the GPU. Called by the game each frame. */
  sync(): void {
    if (!this.dirty) return;
    const n = this.next;
    this.state.fill(0, 0, n);
    for (let i = 0; i < n; i++) {
      if (this.alive[i]) this.resolve(i);
    }
    for (const batch of this.renderer.batches) {
      const ents = batch.entities;
      if (ents.length > 0) this.renderer.reserveBatch(batch, ents.length);
      const data = batch.data;
      let count = 0;
      for (let k = 0; k < ents.length; k++) {
        const e = ents[k];
        if (!this.alive[e] || !this.visible[e]) continue;
        const o = count * INSTANCE_FLOATS;
        writeInstanceMatrix(
          data, o,
          this.wx[e], this.wy[e], this.wz[e],
          this.wq[e * 4], this.wq[e * 4 + 1], this.wq[e * 4 + 2], this.wq[e * 4 + 3],
          this.ws[e * 3], this.ws[e * 3 + 1], this.ws[e * 3 + 2],
        );
        data[o + 12] = this.cr[e];
        data[o + 13] = this.cg[e];
        data[o + 14] = this.cb[e];
        data[o + 15] = this.ca[e];
        count++;
      }
      this.renderer.uploadBatch(batch, count);
    }
    this.dirty = false;
  }

  // Compute world transforms of entity i, resolving its parent chain first.
  // This works for any spawn order (a child may have a lower id than its parent).
  private resolve(i: number): void {
    const st = this.state[i];
    if (st === 2) return;
    if (st === 1) {
      // A loop in the parent chain. Cut it so the transform stays finite.
      this.parent[i] = -1;
    } else {
      this.state[i] = 1;
      const p0 = this.parent[i];
      if (p0 >= 0 && p0 < this.cap && this.alive[p0]) this.resolve(p0);
    }
    let tx = this.px[i], ty = this.py[i], tz = this.pz[i];
    let qx = this.qx[i], qy = this.qy[i], qz = this.qz[i], qw = this.qw[i];
    let sx = this.sx[i], sy = this.sy[i], sz = this.sz[i];
    const p = this.parent[i];
    if (p >= 0 && p < this.cap && this.alive[p] && p !== i) {
      const pq: Quat = [this.wq[p * 4], this.wq[p * 4 + 1], this.wq[p * 4 + 2], this.wq[p * 4 + 3]];
      const psx = this.ws[p * 3], psy = this.ws[p * 3 + 1], psz = this.ws[p * 3 + 2];
      const r = quatRotate(pq, tx * psx, ty * psy, tz * psz);
      tx = this.wx[p] + r[0];
      ty = this.wy[p] + r[1];
      tz = this.wz[p] + r[2];
      const q = quatMul(pq, [qx, qy, qz, qw]);
      qx = q[0]; qy = q[1]; qz = q[2]; qw = q[3];
      sx *= psx; sy *= psy; sz *= psz;
    }
    this.wx[i] = tx;
    this.wy[i] = ty;
    this.wz[i] = tz;
    this.wq[i * 4] = qx;
    this.wq[i * 4 + 1] = qy;
    this.wq[i * 4 + 2] = qz;
    this.wq[i * 4 + 3] = qw;
    this.ws[i * 3] = sx;
    this.ws[i * 3 + 1] = sy;
    this.ws[i * 3 + 2] = sz;
    this.state[i] = 2;
  }

  // True when making `parent` the parent of `id` would create a loop.
  private wouldCycle(id: number, parent: number): boolean {
    let p = parent;
    let guard = 0;
    while (p >= 0) {
      if (p === id) return true;
      if (p >= this.cap || !this.alive[p]) return false;
      p = this.parent[p];
      if (++guard > this.cap) return true;
    }
    return false;
  }

  private applyOptions(id: Entity, opts: SpawnOptions, fallbackColor: Color | undefined): void {
    if (opts.at) {
      this.px[id] = opts.at[0];
      this.py[id] = opts.at[1];
      this.pz[id] = opts.at[2];
    }
    if (opts.rot) {
      const q = quatFromEuler(opts.rot[0], opts.rot[1], opts.rot[2]);
      this.qx[id] = q[0];
      this.qy[id] = q[1];
      this.qz[id] = q[2];
      this.qw[id] = q[3];
    }
    if (opts.scale !== undefined) {
      if (typeof opts.scale === 'number') {
        this.sx[id] = this.sy[id] = this.sz[id] = opts.scale;
      } else {
        this.sx[id] = opts.scale[0];
        this.sy[id] = opts.scale[1];
        this.sz[id] = opts.scale[2];
      }
    }
    const color = opts.color ?? fallbackColor;
    if (color !== undefined) {
      const c = toRgba(color);
      this.cr[id] = c[0];
      this.cg[id] = c[1];
      this.cb[id] = c[2];
      this.ca[id] = c[3];
    }
    if (opts.visible !== undefined) this.visible[id] = opts.visible ? 1 : 0;
    if (opts.parent !== undefined) {
      const p = opts.parent;
      if (p < 0) this.parent[id] = -1;
      else if (p < this.cap && p !== id && !this.wouldCycle(id, p)) this.parent[id] = p;
    }
  }

  private resetEntity(id: number): void {
    this.px[id] = 0; this.py[id] = 0; this.pz[id] = 0;
    this.qx[id] = 0; this.qy[id] = 0; this.qz[id] = 0; this.qw[id] = 1;
    this.sx[id] = 1; this.sy[id] = 1; this.sz[id] = 1;
    this.cr[id] = 1; this.cg[id] = 1; this.cb[id] = 1; this.ca[id] = 1;
    this.parent[id] = -1;
    this.visible[id] = 1;
    this.alive[id] = 0;
    this.batchId[id] = -1;
    this.slot[id] = -1;
  }

  private setCapacity(cap: number): void {
    this.cap = cap;
    this.px = resized(this.px, cap, (n) => new Float32Array(n));
    this.py = resized(this.py, cap, (n) => new Float32Array(n));
    this.pz = resized(this.pz, cap, (n) => new Float32Array(n));
    this.qx = resized(this.qx, cap, (n) => new Float32Array(n));
    this.qy = resized(this.qy, cap, (n) => new Float32Array(n));
    this.qz = resized(this.qz, cap, (n) => new Float32Array(n));
    this.qw = resized(this.qw, cap, (n) => new Float32Array(n));
    this.sx = resized(this.sx, cap, (n) => new Float32Array(n));
    this.sy = resized(this.sy, cap, (n) => new Float32Array(n));
    this.sz = resized(this.sz, cap, (n) => new Float32Array(n));
    this.cr = resized(this.cr, cap, (n) => new Float32Array(n));
    this.cg = resized(this.cg, cap, (n) => new Float32Array(n));
    this.cb = resized(this.cb, cap, (n) => new Float32Array(n));
    this.ca = resized(this.ca, cap, (n) => new Float32Array(n));
    this.parent = resized(this.parent, cap, (n) => new Int32Array(n));
    this.visible = resized(this.visible, cap, (n) => new Uint8Array(n));
    this.alive = resized(this.alive, cap, (n) => new Uint8Array(n));
    this.batchId = resized(this.batchId, cap, (n) => new Int32Array(n));
    this.slot = resized(this.slot, cap, (n) => new Int32Array(n));
    this.wx = resized(this.wx, cap, (n) => new Float32Array(n));
    this.wy = resized(this.wy, cap, (n) => new Float32Array(n));
    this.wz = resized(this.wz, cap, (n) => new Float32Array(n));
    this.wq = resized(this.wq, cap * 4, (n) => new Float32Array(n));
    this.ws = resized(this.ws, cap * 3, (n) => new Float32Array(n));
    this.state = resized(this.state, cap, (n) => new Uint8Array(n));
  }
}
