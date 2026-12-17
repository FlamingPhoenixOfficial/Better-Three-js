// Basic tests for the pure (non-GPU) parts of the built library.
// Run after "npm run build":  npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { circleVsBox, moveCircle, circlesOverlap, boxesOverlap } from '../dist/physics.js';
import { save, load, has, remove } from '../dist/save.js';
import { parseGLTF } from '../dist/gltf.js';

test('physics: a circle that overlaps a box is pushed out', () => {
  const box = { x: 0, z: 0, halfW: 1, halfD: 1 };
  assert.equal(circleVsBox(3, 0, 0.5, box), null);
  const p = circleVsBox(1.2, 0, 0.5, box);
  assert.ok(p);
  assert.ok(Math.abs(p[0] - 1.5) < 1e-9);
  assert.ok(Math.abs(p[1]) < 1e-9);
});

test('physics: a circle inside a box is pushed to the nearest side', () => {
  const box = { x: 2, z: 0, halfW: 1, halfD: 1 };
  // Near the right side of the box: push out to the right.
  const p = circleVsBox(2.7, 0, 0.5, box);
  assert.ok(p);
  assert.ok(Math.abs(p[0] - 3.5) < 1e-9, `x was ${p?.[0]}`);
  assert.ok(Math.abs(p[1]) < 1e-9);
  // Near the left side: push out to the left.
  const q = circleVsBox(1.6, 0, 0.5, box);
  assert.ok(q);
  assert.ok(Math.abs(q[0] - 0.5) < 1e-9, `x was ${q?.[0]}`);
});

test('physics: moveCircle slides along a box', () => {
  const box = { x: 2, z: 0, halfW: 1, halfD: 1 };
  const r = moveCircle(0, 0, 2.5, 0, 0.5, [box]);
  assert.equal(r.hit, true);
  assert.ok(r.x >= 3.5 - 1e-9, `x was ${r.x}`);
});

test('physics: overlap helpers', () => {
  assert.equal(circlesOverlap(0, 0, 1, 1.5, 0, 1), true);
  assert.equal(circlesOverlap(0, 0, 1, 3, 0, 1), false);
  assert.equal(boxesOverlap(0, 0, 1, 1, 1.5, 0, 1, 1), true);
  assert.equal(boxesOverlap(0, 0, 1, 1, 2.5, 0, 1, 1), false);
});

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('save: round trip with a custom storage', () => {
  const storage = memoryStorage();
  const opts = { storage, prefix: 'test:' };
  assert.equal(has('score', opts), false);
  assert.equal(save('score', { best: 12, name: 'hero' }, opts), true);
  assert.equal(has('score', opts), true);
  assert.deepEqual(load('score', null, opts), { best: 12, name: 'hero' });
  remove('score', opts);
  assert.equal(load('score', 'fallback', opts), 'fallback');
});

test('save: broken data returns the fallback', () => {
  const storage = memoryStorage();
  storage.setItem('x:bad', '{not json');
  const opts = { storage, prefix: 'x:' };
  assert.equal(load('bad', 42, opts), 42);
});

test('gltf: parses the sample model', () => {
  const text = readFileSync(fileURLToPath(new URL('../site/public/sample.gltf', import.meta.url)), 'utf8');
  const data = new TextEncoder().encode(text).buffer;
  const parsed = parseGLTF(data);
  assert.equal(parsed.primitives.length, 1);
  const prim = parsed.primitives[0];
  assert.equal(prim.vertices.length, 6 * 8);
  assert.equal(prim.indices.length, 24);
  assert.deepEqual(prim.color, [1.0, 0.56, 0.2, 1.0]);
  // First vertex position: top of the gem (0, 1.2, 0).
  assert.equal(prim.vertices[0], 0);
  assert.ok(Math.abs(prim.vertices[1] - 1.2) < 1e-6);
  assert.equal(prim.vertices[2], 0);
  let maxIndex = 0;
  for (const i of prim.indices) maxIndex = Math.max(maxIndex, i);
  assert.ok(maxIndex < 6);
});
