import type { Vec3 } from './math';
import type { Entity, World } from './world';
export type CameraTarget = Entity | Vec3 | null;
export interface CameraRig {
    kind: 'topDown' | 'thirdPerson';
    target: CameraTarget;
    /** Rotation around the target, in radians. */
    yaw: number;
    /** Field of view, in degrees. */
    fov: number;
    near: number;
    far: number;
    /** Top-down: height above the target and horizontal distance behind it. */
    height: number;
    back: number;
    /** Third-person: distance from the target, look-at height, pitch in radians. */
    distance: number;
    pitch: number;
    lookHeight: number;
    /** World-space values, filled by update(). */
    eye: Vec3;
    focus: Vec3;
    targetPos: Vec3;
}
export interface TopDownOptions {
    height?: number;
    back?: number;
    yaw?: number;
    fov?: number;
    near?: number;
    far?: number;
}
export interface ThirdPersonOptions {
    distance?: number;
    height?: number;
    yaw?: number;
    pitch?: number;
    fov?: number;
    lookHeight?: number;
    near?: number;
    far?: number;
}
export declare class Cameras {
    private readonly world;
    rig: CameraRig;
    constructor(world: World);
    topDown(target?: CameraTarget, opts?: TopDownOptions): CameraRig;
    thirdPerson(target?: CameraTarget, opts?: ThirdPersonOptions): CameraRig;
    update(): CameraRig;
    private makeTopDown;
}
