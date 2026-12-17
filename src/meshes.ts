// Mesh definitions and built-in shapes.
// Vertex layout (interleaved, 8 floats = 32 bytes): position xyz, normal xyz, uv.

export interface GeometryData {
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly radius: number;
}

export interface MeshDef {
  readonly name: string;
  readonly builtin?: 'cube' | 'sphere' | 'plane';
  readonly geometry?: GeometryData;
}

export const Cube: MeshDef = Object.freeze({ name: 'Cube', builtin: 'cube' as const });
export const Sphere: MeshDef = Object.freeze({ name: 'Sphere', builtin: 'sphere' as const });
export const Plane: MeshDef = Object.freeze({ name: 'Plane', builtin: 'plane' as const });

/** Make a custom mesh from geometry data (used by the glTF loader). */
export function createMesh(name: string, geometry: GeometryData): MeshDef {
  return Object.freeze({ name, geometry });
}

const FLOATS_PER_VERTEX = 8;

function generateCube(): GeometryData {
  // Each face: normal n, tangent u, bitangent v. Corners: n/2 + u/2*su + v/2*sv.
  const faces: [number[], number[], number[]][] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const verts: number[] = [];
  const idx: number[] = [];
  const corner: [number, number, number][] = [[-1, -1, 0], [1, -1, 1], [1, 1, 2], [-1, 1, 3]];
  const uvs: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let base = 0;
  for (const [n, u, v] of faces) {
    for (const [su, sv] of corner) {
      const px = (n[0] + u[0] * su + v[0] * sv) * 0.5;
      const py = (n[1] + u[1] * su + v[1] * sv) * 0.5;
      const pz = (n[2] + u[2] * su + v[2] * sv) * 0.5;
      verts.push(px, py, pz, n[0], n[1], n[2], uvs[base % 4][0], uvs[base % 4][1]);
      base++;
    }
    const b = base - 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(idx),
    radius: Math.sqrt(3) * 0.5,
  };
}

function generateSphere(segments = 24, rings = 16): GeometryData {
  const verts: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const theta = (r / rings) * Math.PI;
    const y = Math.cos(theta);
    const rad = Math.sin(theta);
    for (let s = 0; s <= segments; s++) {
      const phi = (s / segments) * Math.PI * 2;
      const x = Math.cos(phi) * rad;
      const z = Math.sin(phi) * rad;
      verts.push(x * 0.5, y * 0.5, z * 0.5, x, y, z, s / segments, r / rings);
    }
  }
  const row = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * row + s;
      const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(idx),
    radius: 0.5,
  };
}

function generatePlane(): GeometryData {
  // 1 x 1 plane on the XZ ground, facing +Y, centered at the origin.
  const verts = new Float32Array([
    -0.5, 0, -0.5, 0, 1, 0, 0, 0,
    0.5, 0, -0.5, 0, 1, 0, 1, 0,
    0.5, 0, 0.5, 0, 1, 0, 1, 1,
    -0.5, 0, 0.5, 0, 1, 0, 0, 1,
  ]);
  return {
    vertices: verts,
    indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
    radius: Math.SQRT1_2,
  };
}

const builtinCache = new Map<string, GeometryData>();

export function builtinGeometry(kind: 'cube' | 'sphere' | 'plane'): GeometryData {
  let geo = builtinCache.get(kind);
  if (!geo) {
    geo = kind === 'cube' ? generateCube() : kind === 'sphere' ? generateSphere() : generatePlane();
    builtinCache.set(kind, geo);
  }
  return geo;
}

export function geometryOf(mesh: MeshDef): GeometryData {
  if (mesh.geometry) return mesh.geometry;
  if (mesh.builtin) return builtinGeometry(mesh.builtin);
  throw new Error(`Mesh "${mesh.name}" has no geometry.`);
}

export const VERTEX_FLOATS = FLOATS_PER_VERTEX;
