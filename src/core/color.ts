import { hexToRgb } from './math';
import type { Color } from '../types';

/** Convert any Color form (hex number or RGB(A) floats) to [r, g, b, a] in 0..1. */
export function toRgba(color: Color): [number, number, number, number] {
  if (typeof color === 'number') {
    const [r, g, b] = hexToRgb(color);
    return [r, g, b, 1];
  }
  return [color[0], color[1], color[2], color[3] ?? 1];
}
