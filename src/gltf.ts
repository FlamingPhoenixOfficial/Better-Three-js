// Minimal glTF 2.0 (.gltf and .glb) loader, from scratch.
// Merges all triangle primitives into one mesh, with the first material's color and base texture.

import { createMesh } from './meshes';
import type { Model, Texture } from './types';

export interface GLTFPrimitive {
  /** Interleaved vertices: position xyz, normal xyz, uv (8 floats per vertex). */
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly color: [number, number, number, number] | null;
  readonly textureSource: number;
}

export interface GLTFImage {
  readonly bytes: Uint8Array | null;
  readonly mimeType: string;
  readonly uri: string | null;
}

export interface ParsedGLTF {
  readonly primitives: GLTFPrimitive[];
  readonly images: GLTFImage[];
  readonly baseUrl: string;
}

interface AccessorJson {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}

interface PrimitiveJson {
  attributes?: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GLTFJson {
  buffers?: { uri?: string; byteLength: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors?: AccessorJson[];
  meshes?: { primitives?: PrimitiveJson[] }[];
  materials?: {
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      baseColorTexture?: { index: number };
    };
  }[];
  textures?: { source?: number }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
}

const COMPONENT_SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function split(data: ArrayBuffer): { json: GLTFJson; bin: Uint8Array | null } {
  const view = new DataView(data);
  if (view.byteLength >= 12 && view.getUint32(0, true) === 0x46546c67) {
    let offset = 12;
    let jsonText = '';
    let bin: Uint8Array | null = null;
    while (offset + 8 <= view.byteLength) {
      const len = view.getUint32(offset, true);
      const type = view.getUint32(offset + 4, true);
      const start = offset + 8;
      if (type === 0x4e4f534a) jsonText = new TextDecoder().decode(new Uint8Array(data, start, len));
      else if (type === 0x004e4942) bin = new Uint8Array(data, start, len);
      offset = start + len;
    }
    if (!jsonText) throw new Error('GLB file has no JSON chunk.');
    return { json: JSON.parse(jsonText) as GLTFJson, bin };
  }
  return { json: JSON.parse(new TextDecoder().decode(new Uint8Array(data))) as GLTFJson, bin: null };
}

function decodeDataUri(uri: string): { mime: string; bytes: Uint8Array } {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new Error('Bad data URI in glTF file.');
  const meta = uri.slice(5, comma);
  const body = uri.slice(comma + 1);
  const mime = meta.split(';')[0] || 'application/octet-stream';
  if (meta.endsWith(';base64')) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  return { mime, bytes: new TextEncoder().encode(decodeURIComponent(body)) };
}

function computeNormals(pos: Float32Array, indices: Uint32Array): Float32Array {
  const nor = new Float32Array(pos.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      nor[i] += nx;
      nor[i + 1] += ny;
      nor[i + 2] += nz;
    }
  }
  for (let i = 0; i < nor.length; i += 3) {
    const len = Math.hypot(nor[i], nor[i + 1], nor[i + 2]);
    if (len > 1e-8) {
      nor[i] /= len;
      nor[i + 1] /= len;
      nor[i + 2] /= len;
    } else {
      nor[i] = 0;
      nor[i + 1] = 1;
      nor[i + 2] = 0;
    }
  }
  return nor;
}

/** Parse glTF or GLB bytes. External .bin buffers must be passed in `external` (loadGLTF does this). */
export function parseGLTF(
  data: ArrayBuffer,
  external: Record<string, Uint8Array> = {},
  baseUrl = '',
): ParsedGLTF {
  const { json, bin } = split(data);
  const buffers: Uint8Array[] = (json.buffers ?? []).map((b, i) => {
    if (b.uri === undefined) {
      if (i === 0 && bin) return bin;
      throw new Error('A glTF buffer has no data.');
    }
    if (b.uri.startsWith('data:')) return decodeDataUri(b.uri).bytes;
    const ext = external[b.uri];
    if (!ext) throw new Error(`The glTF file needs the external buffer "${b.uri}".`);
    return ext;
  });
  const views = json.bufferViews ?? [];
  const accessors = json.accessors ?? [];

  const readFloats = (index: number): Float32Array => {
    const acc = accessors[index];
    const comps = TYPE_COUNT[acc.type] ?? 1;
    const size = COMPONENT_SIZE[acc.componentType] ?? 4;
    const out = new Float32Array(acc.count * comps);
    if (acc.bufferView === undefined) return out;
    const bv = views[acc.bufferView];
    const buf = buffers[bv.buffer];
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const stride = bv.byteStride ?? comps * size;
    const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < comps; c++) {
        const o = base + i * stride + c * size;
        let v = 0;
        switch (acc.componentType) {
          case 5120: v = dv.getInt8(o); break;
          case 5121: v = dv.getUint8(o); break;
          case 5122: v = dv.getInt16(o, true); break;
          case 5123: v = dv.getUint16(o, true); break;
          case 5125: v = dv.getUint32(o, true); break;
          case 5126: v = dv.getFloat32(o, true); break;
          default: break;
        }
        out[i * comps + c] = v;
      }
    }
    return out;
  };

  const readIndices = (index: number): Uint32Array => {
    const acc = accessors[index];
    const size = COMPONENT_SIZE[acc.componentType] ?? 4;
    const out = new Uint32Array(acc.count);
    if (acc.bufferView === undefined) return out;
    const bv = views[acc.bufferView];
    const buf = buffers[bv.buffer];
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    for (let i = 0; i < acc.count; i++) {
      const o = base + i * size;
      switch (acc.componentType) {
        case 5121: out[i] = dv.getUint8(o); break;
        case 5123: out[i] = dv.getUint16(o, true); break;
        case 5125: out[i] = dv.getUint32(o, true); break;
        case 5126: out[i] = Math.max(0, Math.round(dv.getFloat32(o, true))); break;
        default: out[i] = 0; break;
      }
    }
    return out;
  };

  const primitives: GLTFPrimitive[] = [];
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4) continue; // triangles only
      const attrs = prim.attributes ?? {};
      if (attrs.POSITION === undefined) continue;
      const pos = readFloats(attrs.POSITION);
      const vcount = pos.length / 3;
      if (vcount === 0) continue;
      const nor = attrs.NORMAL !== undefined ? readFloats(attrs.NORMAL) : null;
      const uv = attrs.TEXCOORD_0 !== undefined ? readFloats(attrs.TEXCOORD_0) : null;
      let indices: Uint32Array;
      if (prim.indices !== undefined) {
        indices = readIndices(prim.indices);
      } else {
        indices = new Uint32Array(vcount);
        for (let i = 0; i < vcount; i++) indices[i] = i;
      }
      const normals = nor && nor.length >= vcount * 3 ? nor : computeNormals(pos, indices);

      const vertices = new Float32Array(vcount * 8);
      for (let i = 0; i < vcount; i++) {
        const o = i * 8;
        vertices[o] = pos[i * 3];
        vertices[o + 1] = pos[i * 3 + 1];
        vertices[o + 2] = pos[i * 3 + 2];
        vertices[o + 3] = normals[i * 3];
        vertices[o + 4] = normals[i * 3 + 1];
        vertices[o + 5] = normals[i * 3 + 2];
        vertices[o + 6] = uv ? uv[i * 2] : 0;
        vertices[o + 7] = uv ? uv[i * 2 + 1] : 0;
      }

      let color: [number, number, number, number] | null = null;
      let textureSource = -1;
      if (prim.material !== undefined) {
        const pbr = json.materials?.[prim.material]?.pbrMetallicRoughness;
        if (pbr?.baseColorFactor) {
          const f = pbr.baseColorFactor;
          color = [f[0] ?? 1, f[1] ?? 1, f[2] ?? 1, f[3] ?? 1];
        }
        if (pbr?.baseColorTexture?.index !== undefined) {
          const src = json.textures?.[pbr.baseColorTexture.index]?.source;
          if (src !== undefined) textureSource = src;
        }
      }
      primitives.push({ vertices, indices, color, textureSource });
    }
  }
  if (primitives.length === 0) throw new Error('The glTF file has no triangle meshes.');

  const images: GLTFImage[] = (json.images ?? []).map((img) => {
    if (img.bufferView !== undefined) {
      const bv = views[img.bufferView];
      const buf = buffers[bv.buffer];
      const start = bv.byteOffset ?? 0;
      return { bytes: buf.subarray(start, start + bv.byteLength), mimeType: img.mimeType ?? 'image/png', uri: null };
    }
    if (img.uri?.startsWith('data:')) {
      const d = decodeDataUri(img.uri);
      return { bytes: d.bytes, mimeType: d.mime || 'image/png', uri: null };
    }
    return { bytes: null, mimeType: img.mimeType ?? '', uri: img.uri ?? null };
  });

  return { primitives, images, baseUrl };
}

/** Fetch and parse a .gltf or .glb model from a URL. */
export async function loadGLTF(url: string): Promise<ParsedGLTF> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load model "${url}" (${res.status}).`);
  const data = await res.arrayBuffer();
  const { json } = split(data);
  const external: Record<string, Uint8Array> = {};
  const page = typeof location !== 'undefined' ? location.href : undefined;
  const base = new URL(url, page);
  for (const b of json.buffers ?? []) {
    if (b.uri && !b.uri.startsWith('data:')) {
      const r = await fetch(new URL(b.uri, base));
      if (!r.ok) throw new Error(`Could not load model buffer "${b.uri}" (${r.status}).`);
      external[b.uri] = new Uint8Array(await r.arrayBuffer());
    }
  }
  return parseGLTF(data, external, base.href);
}

/** Turn parsed glTF data into a Model that world.spawn() accepts. */
export async function toModel(
  parsed: ParsedGLTF,
  name: string,
  makeTexture: (bitmap: ImageBitmap) => Texture,
): Promise<Model> {
  const parts = parsed.primitives;
  if (parts.length === 0) throw new Error('The model has no triangle meshes.');
  let vFloats = 0;
  let iCount = 0;
  for (const p of parts) {
    vFloats += p.vertices.length;
    iCount += p.indices.length;
  }
  const vertices = new Float32Array(vFloats);
  const indices = new Uint32Array(iCount);
  let vo = 0, io = 0, base = 0;
  let radius = 0.001;
  for (const p of parts) {
    vertices.set(p.vertices, vo);
    for (let k = 0; k < p.indices.length; k++) indices[io + k] = p.indices[k] + base;
    for (let k = 0; k < p.vertices.length; k += 8) {
      const d = Math.hypot(p.vertices[k], p.vertices[k + 1], p.vertices[k + 2]);
      if (d > radius) radius = d;
    }
    vo += p.vertices.length;
    io += p.indices.length;
    base += p.vertices.length / 8;
  }

  let color: [number, number, number, number] | null = null;
  let textureSource = -1;
  for (const p of parts) {
    if (!color && p.color) color = p.color;
    if (textureSource < 0 && p.textureSource >= 0) textureSource = p.textureSource;
  }

  let texture: Texture | undefined;
  if (textureSource >= 0) {
    const img = parsed.images[textureSource];
    if (img) {
      let blob: Blob | null = null;
      if (img.bytes) {
        const copy = img.bytes.slice();
        blob = new Blob([copy.buffer as ArrayBuffer], { type: img.mimeType || 'image/png' });
      } else if (img.uri && parsed.baseUrl) {
        const page = typeof location !== 'undefined' ? location.href : undefined;
        const res = await fetch(new URL(img.uri, new URL(parsed.baseUrl, page)));
        if (res.ok) blob = await res.blob();
      }
      if (blob) {
        const bitmap = await createImageBitmap(blob);
        texture = makeTexture(bitmap);
        bitmap.close();
      }
    }
  }

  return {
    mesh: createMesh(name, { vertices, indices, radius }),
    texture,
    color: color ?? undefined,
  };
}
