/** Optional, renderer-independent 3D collision detection with layer/mask filtering. */

export type Vec3 = readonly [number, number, number];
export type CollisionLayer = number;

export interface SphereShape {
  readonly type: 'sphere';
  readonly radius: number;
}

export interface BoxShape {
  /** Axis-aligned box half-extents. Rotation is intentionally not modelled. */
  readonly type: 'box';
  readonly halfExtents: Vec3;
}

export type ColliderShape = SphereShape | BoxShape;

export interface ColliderOptions {
  readonly position: Vec3;
  readonly shape: ColliderShape;
  /** Bitfield identifying the layer this collider belongs to. Defaults to bit 0. */
  readonly layer?: CollisionLayer;
  /** Bitfield of layers this collider can interact with. Defaults to every layer. */
  readonly mask?: CollisionLayer;
  readonly userData?: unknown;
}

export interface ColliderSnapshot {
  readonly id: number;
  readonly position: Vec3;
  readonly shape: ColliderShape;
  readonly layer: CollisionLayer;
  readonly mask: CollisionLayer;
  readonly userData: unknown;
}

export interface CollisionContact {
  readonly colliderA: number;
  readonly colliderB: number;
  /** Unit normal pointing from collider A toward collider B. */
  readonly normal: Vec3;
  readonly point: Vec3;
  readonly penetration: number;
}

interface StoredCollider {
  id: number;
  position: [number, number, number];
  shape: ColliderShape;
  layer: number;
  mask: number;
  userData: unknown;
}

const ALL_LAYERS = 0xffff_ffff;

function validVec3(value: Vec3): boolean {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}

function validBits(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= ALL_LAYERS;
}

function cloneShape(shape: ColliderShape): ColliderShape {
  if (shape.type === 'sphere') return { type: 'sphere', radius: shape.radius };
  return { type: 'box', halfExtents: [...shape.halfExtents] as [number, number, number] };
}

function validateShape(shape: ColliderShape): void {
  if (!shape || typeof shape !== 'object') throw new TypeError('Collider shape is required.');
  if (shape.type === 'sphere') {
    if (!Number.isFinite(shape.radius) || shape.radius <= 0) throw new RangeError('Sphere radius must be positive and finite.');
    return;
  }
  if (shape.type === 'box') {
    if (!validVec3(shape.halfExtents) || shape.halfExtents.some((v) => v <= 0)) {
      throw new RangeError('Box half-extents must be positive finite values.');
    }
    return;
  }
  throw new TypeError('Unsupported collider shape.');
}

function snapshot(collider: StoredCollider): ColliderSnapshot {
  return {
    id: collider.id,
    position: [...collider.position],
    shape: cloneShape(collider.shape),
    layer: collider.layer,
    mask: collider.mask,
    userData: collider.userData,
  };
}

function dotLength(x: number, y: number, z: number): number {
  return Math.hypot(x, y, z);
}

function contactSphereSphere(a: StoredCollider, b: StoredCollider): CollisionContact | null {
  const dx = b.position[0] - a.position[0];
  const dy = b.position[1] - a.position[1];
  const dz = b.position[2] - a.position[2];
  const distance = dotLength(dx, dy, dz);
  const radius = (a.shape as SphereShape).radius + (b.shape as SphereShape).radius;
  if (distance > radius) return null;
  const normal: Vec3 = distance > 1e-12 ? [dx / distance, dy / distance, dz / distance] : [1, 0, 0];
  const point: Vec3 = [
    a.position[0] + normal[0] * ((a.shape as SphereShape).radius - Math.max(0, radius - distance) * 0.5),
    a.position[1] + normal[1] * ((a.shape as SphereShape).radius - Math.max(0, radius - distance) * 0.5),
    a.position[2] + normal[2] * ((a.shape as SphereShape).radius - Math.max(0, radius - distance) * 0.5),
  ];
  return { colliderA: a.id, colliderB: b.id, normal, point, penetration: radius - distance };
}

function contactBoxBox(a: StoredCollider, b: StoredCollider): CollisionContact | null {
  const ah = (a.shape as BoxShape).halfExtents;
  const bh = (b.shape as BoxShape).halfExtents;
  const delta = [b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]];
  const overlap = [0, 1, 2].map((axis) => ah[axis] + bh[axis] - Math.abs(delta[axis]));
  if (overlap.some((value) => value < 0)) return null;
  let axis = 0;
  if (overlap[1] < overlap[axis]) axis = 1;
  if (overlap[2] < overlap[axis]) axis = 2;
  const normal = [0, 0, 0];
  normal[axis] = delta[axis] < 0 ? -1 : 1;
  const point = [0, 1, 2].map((i) => (a.position[i] + b.position[i]) * 0.5);
  point[axis] = a.position[axis] + normal[axis] * ah[axis];
  return { colliderA: a.id, colliderB: b.id, normal: normal as [number, number, number], point: point as [number, number, number], penetration: overlap[axis] };
}

/** Contact for a sphere (A) against an axis-aligned box (B). */
function contactSphereBox(a: StoredCollider, b: StoredCollider): CollisionContact | null {
  const radius = (a.shape as SphereShape).radius;
  const half = (b.shape as BoxShape).halfExtents;
  const closest = [0, 1, 2].map((i) => Math.max(b.position[i] - half[i], Math.min(a.position[i], b.position[i] + half[i])));
  const delta = [closest[0] - a.position[0], closest[1] - a.position[1], closest[2] - a.position[2]];
  const distance = dotLength(delta[0], delta[1], delta[2]);
  let normal: number[];
  let penetration: number;
  let point: number[];
  if (distance > 1e-12) {
    if (distance > radius) return null;
    normal = delta.map((v) => v / distance);
    penetration = radius - distance;
    point = closest;
  } else {
    const faces = [0, 1, 2].flatMap((axis) => [
      { axis, sign: -1, distance: a.position[axis] - (b.position[axis] - half[axis]) },
      { axis, sign: 1, distance: (b.position[axis] + half[axis]) - a.position[axis] },
    ]);
    faces.sort((left, right) => left.distance - right.distance);
    const face = faces[0];
    normal = [0, 0, 0];
    normal[face.axis] = -face.sign;
    penetration = radius + face.distance;
    point = [...a.position];
    point[face.axis] = b.position[face.axis] + face.sign * half[face.axis];
  }
  return { colliderA: a.id, colliderB: b.id, normal: normal as [number, number, number], point: point as [number, number, number], penetration };
}

function detectPair(a: StoredCollider, b: StoredCollider): CollisionContact | null {
  if ((a.mask & b.layer) === 0 || (b.mask & a.layer) === 0) return null;
  if (a.shape.type === 'sphere' && b.shape.type === 'sphere') return contactSphereSphere(a, b);
  if (a.shape.type === 'box' && b.shape.type === 'box') return contactBoxBox(a, b);
  if (a.shape.type === 'sphere') return contactSphereBox(a, b);
  const reversed = contactSphereBox(b, a);
  if (!reversed) return null;
  return {
    colliderA: a.id,
    colliderB: b.id,
    normal: [-reversed.normal[0], -reversed.normal[1], -reversed.normal[2]],
    point: reversed.point,
    penetration: reversed.penetration,
  };
}

/**
 * Simple O(n²) collision world for small/medium scenes.
 * It detects contacts only; it does not integrate bodies or resolve impulses.
 */
export class CollisionWorld3D {
  private nextId = 1;
  private readonly colliders = new Map<number, StoredCollider>();

  get size(): number { return this.colliders.size; }

  add(options: ColliderOptions): number {
    if (!validVec3(options.position)) throw new TypeError('Collider position must contain three finite numbers.');
    validateShape(options.shape);
    const layer = options.layer ?? 1;
    const mask = options.mask ?? ALL_LAYERS;
    if (!validBits(layer) || !validBits(mask)) throw new RangeError('Collision layer and mask must be unsigned 32-bit integers.');
    if (!Number.isSafeInteger(this.nextId)) throw new RangeError('Collider ID space exhausted.');
    const id = this.nextId++;
    this.colliders.set(id, {
      id,
      position: [...options.position],
      shape: cloneShape(options.shape),
      layer,
      mask,
      userData: options.userData,
    });
    return id;
  }

  remove(id: number): boolean {
    return this.colliders.delete(id);
  }

  get(id: number): ColliderSnapshot | undefined {
    const collider = this.colliders.get(id);
    return collider ? snapshot(collider) : undefined;
  }

  setPosition(id: number, position: Vec3): void {
    if (!validVec3(position)) throw new TypeError('Collider position must contain three finite numbers.');
    const collider = this.require(id);
    collider.position = [...position];
  }

  setShape(id: number, shape: ColliderShape): void {
    validateShape(shape);
    this.require(id).shape = cloneShape(shape);
  }

  setFilter(id: number, layer: CollisionLayer, mask: CollisionLayer): void {
    if (!validBits(layer) || !validBits(mask)) throw new RangeError('Collision layer and mask must be unsigned 32-bit integers.');
    const collider = this.require(id);
    collider.layer = layer;
    collider.mask = mask;
  }

  /** Return contacts in stable collider-ID order, with each pair reported once. */
  detect(): CollisionContact[] {
    const items = [...this.colliders.values()];
    const contacts: CollisionContact[] = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const contact = detectPair(items[i], items[j]);
        if (contact) contacts.push(contact);
      }
    }
    return contacts;
  }

  clear(): void {
    this.colliders.clear();
  }

  private require(id: number): StoredCollider {
    const collider = this.colliders.get(id);
    if (!collider) throw new Error(`Unknown collider ID: ${id}`);
    return collider;
  }
}
