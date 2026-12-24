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
/**
 * Simple O(n²) collision world for small/medium scenes.
 * It detects contacts only; it does not integrate bodies or resolve impulses.
 */
export declare class CollisionWorld3D {
    private nextId;
    private readonly colliders;
    get size(): number;
    add(options: ColliderOptions): number;
    remove(id: number): boolean;
    get(id: number): ColliderSnapshot | undefined;
    setPosition(id: number, position: Vec3): void;
    setShape(id: number, shape: ColliderShape): void;
    setFilter(id: number, layer: CollisionLayer, mask: CollisionLayer): void;
    /** Return contacts in stable collider-ID order, with each pair reported once. */
    detect(): CollisionContact[];
    clear(): void;
    private require;
}
