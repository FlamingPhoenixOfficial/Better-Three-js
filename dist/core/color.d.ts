import type { Color } from '../types';
/** Convert any Color form (hex number or RGB(A) floats) to [r, g, b, a] in 0..1. */
export declare function toRgba(color: Color): [number, number, number, number];
