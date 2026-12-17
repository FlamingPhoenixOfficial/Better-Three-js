import type { MeshDef } from './meshes';

/** A color: hex number (0xff8844) or RGB(A) floats in 0..1. */
export type Color =
  | number
  | [number, number, number]
  | [number, number, number, number];

export interface Texture {
  readonly id: number;
  readonly gpu: GPUTexture;
}

/** A loaded model: a mesh plus an optional texture and color. */
export interface Model {
  readonly mesh: MeshDef;
  readonly texture?: Texture;
  readonly color?: Color;
}
