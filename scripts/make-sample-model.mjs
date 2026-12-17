// Generates site/public/sample.gltf: a small octahedron gem with a base color.
// Run: node scripts/make-sample-model.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../site/public/sample.gltf');

// Octahedron: 6 vertices, 8 triangles.
const positions = [
  0, 1.2, 0,
  0, -1.2, 0,
  1, 0, 0,
  0, 0, 1,
  -1, 0, 0,
  0, 0, -1,
];
const indices = [
  0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 2, 5,
  1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 2,
];
const normals = positions.map((v) => v);

const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.from(new Float32Array(normals).buffer);
const idxBytes = Buffer.from(new Uint16Array(indices).buffer);
const buffer = Buffer.concat([posBytes, norBytes, idxBytes]);

const gltf = {
  asset: { version: '2.0', generator: 'better-three-js sample generator' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'gem' }],
  meshes: [{
    name: 'gem',
    primitives: [{
      attributes: { POSITION: 0, NORMAL: 1 },
      indices: 2,
      material: 0,
      mode: 4,
    }],
  }],
  materials: [{
    name: 'gem-orange',
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 0.56, 0.2, 1.0],
      metallicFactor: 0.1,
      roughnessFactor: 0.45,
    },
  }],
  accessors: [
    {
      bufferView: 0,
      componentType: 5126,
      count: 6,
      type: 'VEC3',
      min: [-1, -1.2, -1],
      max: [1, 1.2, 1],
    },
    {
      bufferView: 1,
      componentType: 5126,
      count: 6,
      type: 'VEC3',
    },
    {
      bufferView: 2,
      componentType: 5123,
      count: 24,
      type: 'SCALAR',
    },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBytes.length },
    { buffer: 0, byteOffset: posBytes.length, byteLength: norBytes.length },
    { buffer: 0, byteOffset: posBytes.length + norBytes.length, byteLength: idxBytes.length },
  ],
  buffers: [{
    uri: `data:application/octet-stream;base64,${buffer.toString('base64')}`,
    byteLength: buffer.length,
  }],
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(gltf, null, 2) + '\n');
console.log(`Wrote ${out} (${buffer.length} bytes of geometry)`);
