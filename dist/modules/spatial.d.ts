/** Small, renderer-independent 3D spatial query helpers. */
export type Vec3 = readonly [number, number, number];
export interface RayHit {
    /** Ray parameter t: origin + direction * distance. Direction need not be normalized. */
    distance: number;
    point: [number, number, number];
}
/** Inclusive axis-aligned bounding-box overlap test. */
export declare function aabbOverlap3D(aMin: Vec3, aMax: Vec3, bMin: Vec3, bMax: Vec3): boolean;
/** Returns true when a point is inside or on the boundary of an AABB. */
export declare function pointInAabb3D(point: Vec3, min: Vec3, max: Vec3): boolean;
/** Ray/AABB slab test. Returns the nearest non-negative hit, or null. */
export declare function raycastAabb(origin: Vec3, direction: Vec3, min: Vec3, max: Vec3, maxDistance?: number): RayHit | null;
/** Ray/sphere test. Returns the nearest non-negative hit, or null. */
export declare function raycastSphere(origin: Vec3, direction: Vec3, center: Vec3, radius: number, maxDistance?: number): RayHit | null;
