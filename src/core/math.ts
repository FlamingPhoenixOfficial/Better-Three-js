// Small, allocation-light math helpers. Vectors are plain tuples.
// Matrices are column-major Float32Array(16), as WebGPU / WGSL expect.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // [x, y, z, w]

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function quatMul(a: Quat, b: Quat): Quat {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Euler angles in radians, applied as Y then X then Z. */
export function quatFromEuler(x: number, y: number, z: number): Quat {
  const cx = Math.cos(x * 0.5), sx = Math.sin(x * 0.5);
  const cy = Math.cos(y * 0.5), sy = Math.sin(y * 0.5);
  const cz = Math.cos(z * 0.5), sz = Math.sin(z * 0.5);
  const qy: Quat = [0, sy, 0, cy];
  const qx: Quat = [sx, 0, 0, cx];
  const qz: Quat = [0, 0, sz, cz];
  return quatMul(qy, quatMul(qx, qz));
}

export function quatRotate(q: Quat, x: number, y: number, z: number): Vec3 {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + (qy * tz - qz * ty),
    y + qw * ty + (qz * tx - qx * tz),
    z + qw * tz + (qx * ty - qy * tx),
  ];
}

/** Write the 3x4 rotation-scale + translation rows of one instance. */
export function writeInstanceMatrix(
  out: Float32Array,
  offset: number,
  tx: number, ty: number, tz: number,
  qx: number, qy: number, qz: number, qw: number,
  sx: number, sy: number, sz: number,
): void {
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  out[offset] = (1 - (yy + zz)) * sx;
  out[offset + 1] = (xy - wz) * sy;
  out[offset + 2] = (xz + wy) * sz;
  out[offset + 3] = tx;
  out[offset + 4] = (xy + wz) * sx;
  out[offset + 5] = (1 - (xx + zz)) * sy;
  out[offset + 6] = (yz - wx) * sz;
  out[offset + 7] = ty;
  out[offset + 8] = (xz - wy) * sx;
  out[offset + 9] = (yz + wx) * sy;
  out[offset + 10] = (1 - (xx + yy)) * sz;
  out[offset + 11] = tz;
}

export function mat4Perspective(fovY: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovY * 0.5);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = (far * near) / (near - far);
  return m;
}

export function mat4Ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Float32Array {
  const m = new Float32Array(16);
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = 1 / (near - far);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = near / (near - far);
  m[15] = 1;
  return m;
}

export function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Float32Array {
  let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
  let len = Math.hypot(fx, fy, fz);
  if (len < 1e-8) { fx = 0; fy = 0; fz = -1; len = 1; }
  fx /= len; fy /= len; fz /= len;
  // s = normalize(cross(f, up))
  let sx = fy * up[2] - fz * up[1];
  let sy = fz * up[0] - fx * up[2];
  let sz = fx * up[1] - fy * up[0];
  len = Math.hypot(sx, sy, sz);
  if (len < 1e-8) { sx = 1; sy = 0; sz = 0; len = 1; }
  sx /= len; sy /= len; sz /= len;
  // u = cross(s, f)
  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;
  const m = new Float32Array(16);
  m[0] = sx; m[1] = ux; m[2] = -fx; m[3] = 0;
  m[4] = sy; m[5] = uy; m[6] = -fy; m[7] = 0;
  m[8] = sz; m[9] = uz; m[10] = -fz; m[11] = 0;
  m[12] = -(sx * eye[0] + sy * eye[1] + sz * eye[2]);
  m[13] = -(ux * eye[0] + uy * eye[1] + uz * eye[2]);
  m[14] = fx * eye[0] + fy * eye[1] + fz * eye[2];
  m[15] = 1;
  return m;
}

export function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** Six normalized frustum planes [a,b,c,d] from a view-projection matrix (WebGPU z in 0..1). */
export function frustumPlanes(m: Float32Array, out = new Float32Array(24)): Float32Array {
  const r0x = m[0], r0y = m[4], r0z = m[8], r0w = m[12];
  const r1x = m[1], r1y = m[5], r1z = m[9], r1w = m[13];
  const r2x = m[2], r2y = m[6], r2z = m[10], r2w = m[14];
  const r3x = m[3], r3y = m[7], r3z = m[11], r3w = m[15];
  const raw: number[][] = [
    [r3x + r0x, r3y + r0y, r3z + r0z, r3w + r0w], // left
    [r3x - r0x, r3y - r0y, r3z - r0z, r3w - r0w], // right
    [r3x + r1x, r3y + r1y, r3z + r1z, r3w + r1w], // bottom
    [r3x - r1x, r3y - r1y, r3z - r1z, r3w - r1w], // top
    [r2x, r2y, r2z, r2w],                         // near (z >= 0)
    [r3x - r2x, r3y - r2y, r3z - r2z, r3w - r2w], // far
  ];
  for (let i = 0; i < 6; i++) {
    const p = raw[i];
    const len = Math.hypot(p[0], p[1], p[2]) || 1;
    out[i * 4] = p[0] / len;
    out[i * 4 + 1] = p[1] / len;
    out[i * 4 + 2] = p[2] / len;
    out[i * 4 + 3] = p[3] / len;
  }
  return out;
}

export function hexToRgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
