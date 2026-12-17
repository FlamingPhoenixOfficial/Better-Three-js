export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export declare function clamp(v: number, lo: number, hi: number): number;
export declare function quatMul(a: Quat, b: Quat): Quat;
/** Euler angles in radians, applied as Y then X then Z. */
export declare function quatFromEuler(x: number, y: number, z: number): Quat;
export declare function quatRotate(q: Quat, x: number, y: number, z: number): Vec3;
/** Write the 3x4 rotation-scale + translation rows of one instance. */
export declare function writeInstanceMatrix(out: Float32Array, offset: number, tx: number, ty: number, tz: number, qx: number, qy: number, qz: number, qw: number, sx: number, sy: number, sz: number): void;
export declare function mat4Perspective(fovY: number, aspect: number, near: number, far: number): Float32Array;
export declare function mat4Ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Float32Array;
export declare function mat4LookAt(eye: Vec3, target: Vec3, up?: Vec3): Float32Array;
export declare function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array;
/** Six normalized frustum planes [a,b,c,d] from a view-projection matrix (WebGPU z in 0..1). */
export declare function frustumPlanes(m: Float32Array, out?: Float32Array<ArrayBuffer>): Float32Array;
export declare function hexToRgb(hex: number): [number, number, number];
