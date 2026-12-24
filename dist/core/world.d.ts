import { type Batch, type Renderer } from '../render/renderer';
import { type Vec3 } from './math';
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
export declare class World {
    private readonly renderer;
    dirty: boolean;
    private cap;
    private next;
    private live;
    private free;
    private px;
    private py;
    private pz;
    private qx;
    private qy;
    private qz;
    private qw;
    private sx;
    private sy;
    private sz;
    private cr;
    private cg;
    private cb;
    private ca;
    private parent;
    private visible;
    private alive;
    private batchId;
    private slot;
    private wx;
    private wy;
    private wz;
    private wq;
    private ws;
    private state;
    constructor(renderer: Renderer);
    /** Number of live entities. */
    get count(): number;
    get batches(): Batch[];
    /**
     * Add an object. Pass a mesh (Cube, Sphere, Plane, createMesh) or a loaded model.
     * Pass null for an invisible object (a transform or a camera target).
     */
    spawn(mesh?: Spawnable | null, opts?: SpawnOptions): Entity;
    /** Change one or more properties of an entity. */
    set(id: Entity, opts: SpawnOptions): void;
    move(id: Entity, dx: number, dy: number, dz: number): void;
    /** Turn an entity around the world Y axis (yaw), with optional pitch and roll, in radians. */
    turn(id: Entity, yaw: number, pitch?: number, roll?: number): void;
    /** Local position (relative to the parent; world position for top-level objects). */
    positionOf(id: Entity): Vec3;
    /** World position, after the last sync. */
    worldPositionOf(id: Entity): Vec3;
    destroy(id: Entity): void;
    /** Remove every entity. */
    clear(): void;
    /** Copy updated transforms and colors to the GPU. Called by the game each frame. */
    sync(): void;
    private resolve;
    private wouldCycle;
    private applyOptions;
    private resetEntity;
    private setCapacity;
}
