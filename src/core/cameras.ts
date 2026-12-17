// Built-in cameras: top-down orbit and third-person follow.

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

export class Cameras {
  rig: CameraRig;

  constructor(private readonly world: World) {
    this.rig = this.makeTopDown(null, {});
  }

  topDown(target: CameraTarget = null, opts: TopDownOptions = {}): CameraRig {
    this.rig = this.makeTopDown(target, opts);
    return this.rig;
  }

  thirdPerson(target: CameraTarget = null, opts: ThirdPersonOptions = {}): CameraRig {
    this.rig = {
      kind: 'thirdPerson',
      target,
      yaw: opts.yaw ?? 0,
      fov: opts.fov ?? 55,
      near: opts.near ?? 0.1,
      far: opts.far ?? 600,
      height: opts.height ?? 2.0,
      back: 9,
      distance: opts.distance ?? 6,
      pitch: opts.pitch ?? 0.32,
      lookHeight: opts.lookHeight ?? 1.0,
      eye: [0, 0, 0],
      focus: [0, 0, 0],
      targetPos: [0, 0, 0],
    };
    return this.rig;
  }

  update(): CameraRig {
    const rig = this.rig;
    let tx = 0, ty = 0, tz = 0;
    const target = rig.target;
    if (typeof target === 'number') {
      const p = this.world.worldPositionOf(target);
      tx = p[0]; ty = p[1]; tz = p[2];
    } else if (Array.isArray(target)) {
      tx = target[0]; ty = target[1]; tz = target[2];
    }
    rig.targetPos = [tx, ty, tz];
    const sy = Math.sin(rig.yaw);
    const cy = Math.cos(rig.yaw);
    if (rig.kind === 'topDown') {
      rig.eye = [tx + sy * rig.back, ty + rig.height, tz + cy * rig.back];
      rig.focus = [tx, ty, tz];
    } else {
      const horiz = rig.distance * Math.cos(rig.pitch);
      rig.eye = [
        tx + sy * horiz,
        ty + rig.height + Math.sin(rig.pitch) * rig.distance,
        tz + cy * horiz,
      ];
      rig.focus = [tx, ty + rig.lookHeight, tz];
    }
    return rig;
  }

  private makeTopDown(target: CameraTarget, opts: TopDownOptions): CameraRig {
    return {
      kind: 'topDown',
      target,
      yaw: opts.yaw ?? 0,
      fov: opts.fov ?? 50,
      near: opts.near ?? 0.1,
      far: opts.far ?? 600,
      height: opts.height ?? 16,
      back: opts.back ?? 9,
      distance: 6,
      pitch: 0,
      lookHeight: 1,
      eye: [0, 0, 0],
      focus: [0, 0, 0],
      targetPos: [0, 0, 0],
    };
  }
}
