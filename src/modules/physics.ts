// Optional module: simple 3D/ground collisions for boxes and spheres.

export interface Box {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export interface CircleResult {
  x: number;
  z: number;
  hit: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** If the circle overlaps the box, return the pushed-out [x, z]. Else null. */
export function circleVsBox(x: number, z: number, radius: number, box: Box): [number, number] | null {
  const cx = clamp(x, box.x - box.halfW, box.x + box.halfW);
  const cz = clamp(z, box.z - box.halfD, box.z + box.halfD);
  const dx = x - cx;
  const dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const push = (radius - d) / d;
    return [x + dx * push, z + dz * push];
  }
  const left = x - (box.x - box.halfW);
  const right = (box.x + box.halfW) - x;
  const top = z - (box.z - box.halfD);
  const bottom = (box.z + box.halfD) - z;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return [box.x - box.halfW - radius, z];
  if (m === right) return [box.x + box.halfW + radius, z];
  if (m === top) return [x, box.z - box.halfD - radius];
  return [x, box.z + box.halfD + radius];
}

/** Push a circle out of all boxes. */
export function resolveCircle(x: number, z: number, radius: number, boxes: Box[]): CircleResult {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const box of boxes) {
      const p = circleVsBox(x, z, radius, box);
      if (p) {
        x = p[0];
        z = p[1];
        hit = true;
      }
    }
  }
  return { x, z, hit };
}

/** Move a circle by (dx, dz) and slide along any boxes it hits. */
export function moveCircle(
  x: number, z: number, dx: number, dz: number, radius: number, boxes: Box[],
): CircleResult {
  return resolveCircle(x + dx, z + dz, radius, boxes);
}

export function boxesOverlap(
  ax: number, az: number, ahw: number, ahd: number,
  bx: number, bz: number, bhw: number, bhd: number,
): boolean {
  return Math.abs(ax - bx) < ahw + bhw && Math.abs(az - bz) < ahd + bhd;
}

export function circlesOverlap(
  ax: number, az: number, ar: number,
  bx: number, bz: number, br: number,
): boolean {
  const dx = ax - bx;
  const dz = az - bz;
  const r = ar + br;
  return dx * dx + dz * dz < r * r;
}

export function spheresOverlap(
  a: [number, number, number], ra: number,
  b: [number, number, number], rb: number,
): boolean {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  const r = ra + rb;
  return dx * dx + dy * dy + dz * dz < r * r;
}

export function distance2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}
