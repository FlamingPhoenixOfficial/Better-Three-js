/** Small, renderer-independent 3D spatial query helpers. */

export type Vec3 = readonly [number, number, number];

export interface RayHit {
  /** Ray parameter t: origin + direction * distance. Direction need not be normalized. */
  distance: number;
  point: [number, number, number];
}

function finiteVec(v: Vec3): boolean {
  return v.length === 3 && v.every(Number.isFinite);
}

/** Inclusive axis-aligned bounding-box overlap test. */
export function aabbOverlap3D(aMin: Vec3, aMax: Vec3, bMin: Vec3, bMax: Vec3): boolean {
  if (![aMin, aMax, bMin, bMax].every(finiteVec)) return false;
  return aMin[0] <= bMax[0] && aMax[0] >= bMin[0] &&
    aMin[1] <= bMax[1] && aMax[1] >= bMin[1] &&
    aMin[2] <= bMax[2] && aMax[2] >= bMin[2];
}

/** Returns true when a point is inside or on the boundary of an AABB. */
export function pointInAabb3D(point: Vec3, min: Vec3, max: Vec3): boolean {
  if (![point, min, max].every(finiteVec)) return false;
  return point[0] >= min[0] && point[0] <= max[0] &&
    point[1] >= min[1] && point[1] <= max[1] &&
    point[2] >= min[2] && point[2] <= max[2];
}

/** Ray/AABB slab test. Returns the nearest non-negative hit, or null. */
export function raycastAabb(origin: Vec3, direction: Vec3, min: Vec3, max: Vec3, maxDistance = Infinity): RayHit | null {
  if (![origin, direction, min, max].every(finiteVec) || Number.isNaN(maxDistance) || maxDistance < 0) return null;
  if (direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2 < 1e-20) return null;
  for (let axis = 0; axis < 3; axis++) if (min[axis] > max[axis]) return null;
  let near = 0;
  let far = maxDistance;
  for (let axis = 0; axis < 3; axis++) {
    const o = origin[axis], d = direction[axis];
    if (Math.abs(d) < 1e-12) {
      if (o < min[axis] || o > max[axis]) return null;
      continue;
    }
    let t1 = (min[axis] - o) / d;
    let t2 = (max[axis] - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    near = Math.max(near, t1);
    far = Math.min(far, t2);
    if (near > far) return null;
  }
  if (!Number.isFinite(near) || near > maxDistance) return null;
  return { distance: near, point: [origin[0] + direction[0] * near, origin[1] + direction[1] * near, origin[2] + direction[2] * near] };
}

/** Ray/sphere test. Returns the nearest non-negative hit, or null. */
export function raycastSphere(origin: Vec3, direction: Vec3, center: Vec3, radius: number, maxDistance = Infinity): RayHit | null {
  if (![origin, direction, center].every(finiteVec) || !Number.isFinite(radius) || radius < 0 ||
      Number.isNaN(maxDistance) || maxDistance < 0) return null;
  const ox = origin[0] - center[0], oy = origin[1] - center[1], oz = origin[2] - center[2];
  const a = direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2;
  if (a < 1e-20) return null;
  const halfB = ox * direction[0] + oy * direction[1] + oz * direction[2];
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = halfB * halfB - a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  let distance = (-halfB - root) / a;
  if (distance < 0) distance = (-halfB + root) / a;
  if (distance < 0 || distance > maxDistance) return null;
  return { distance, point: [origin[0] + direction[0] * distance, origin[1] + direction[1] * distance, origin[2] + direction[2] * distance] };
}
