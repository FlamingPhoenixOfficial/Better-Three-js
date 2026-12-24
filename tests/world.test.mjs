// Tests for the scene: transforms, parent chains and drawing batches.
// Uses a small fake renderer, so no GPU is needed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../dist/index.js';

function fakeRenderer() {
  const batches = [];
  return {
    batches,
    batchFor(mesh, texture, material) {
      let b = batches.find((candidate) => candidate.mesh === mesh
        && candidate.texture === texture && candidate.material === (material ?? null));
      if (!b) {
        b = { idx: batches.length, mesh, texture, material: material ?? null, entities: [], capacity: 0, data: new Float32Array(0), radius: 0.87, activeCount: 0 };
        batches.push(b);
      }
      return b;
    },
    reserveBatch(b, count) {
      if (count > b.capacity) {
        b.capacity = 256;
        b.data = new Float32Array(256 * 16);
      }
    },
    uploadBatch(b, count) {
      b.activeCount = count;
    },
  };
}

const approx = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('world: a child spawned before its parent still follows the parent', () => {
  const w = new World(fakeRenderer());
  const child = w.spawn(null, { at: [1, 0, 0] });
  const parent = w.spawn(null, { at: [10, 0, 0] });
  w.set(child, { parent });
  w.sync();
  assert.deepEqual(w.worldPositionOf(child), [11, 0, 0]);
  w.set(parent, { at: [20, 5, 0] });
  w.sync();
  assert.deepEqual(w.worldPositionOf(child), [21, 5, 0]);
});

test('world: parent rotation moves the child around the parent', () => {
  const w = new World(fakeRenderer());
  const parent = w.spawn(null, { at: [5, 0, 0], rot: [0, Math.PI / 2, 0] });
  const child = w.spawn(null, { at: [2, 0, 0], parent });
  w.sync();
  const p = w.worldPositionOf(child);
  // +X rotated by +90 degrees around Y points to -Z.
  assert.ok(approx(p[0], 5) && approx(p[2], -2), `got ${p}`);
});

test('world: parent loops are ignored', () => {
  const w = new World(fakeRenderer());
  const a = w.spawn(null, { at: [1, 0, 0] });
  const b = w.spawn(null, { at: [2, 0, 0] });
  w.set(b, { parent: a });
  w.set(a, { parent: b }); // would make a loop: must be ignored
  w.set(a, { parent: a }); // self-parent: ignored
  w.sync();
  assert.deepEqual(w.worldPositionOf(a), [1, 0, 0]);
  assert.deepEqual(w.worldPositionOf(b), [3, 0, 0]);
});

test('world: destroy detaches children and reuses the free id', () => {
  const w = new World(fakeRenderer());
  const parent = w.spawn(null, { at: [10, 0, 0] });
  const child = w.spawn(null, { at: [1, 0, 0], parent });
  w.sync();
  assert.deepEqual(w.worldPositionOf(child), [11, 0, 0]);
  w.destroy(parent);
  assert.equal(w.count, 1);
  w.sync();
  assert.deepEqual(w.worldPositionOf(child), [1, 0, 0]);
  const reused = w.spawn(null, { at: [4, 0, 0] });
  assert.equal(reused, parent);
  assert.equal(w.count, 2);
  w.sync();
  assert.deepEqual(w.worldPositionOf(reused), [4, 0, 0]);
});

test('world: clear removes all entities and batches', () => {
  const r = fakeRenderer();
  const w = new World(r);
  const mesh = { name: 'TestCube', builtin: 'cube' };
  w.spawn(mesh, { at: [0, 0, 0] });
  w.spawn(mesh, { at: [1, 0, 0] });
  w.sync();
  assert.equal(r.batches[0].activeCount, 2);
  w.clear();
  assert.equal(w.count, 0);
  w.sync();
  assert.equal(r.batches[0].activeCount, 0);
});

test('world: hidden entities are not uploaded', () => {
  const r = fakeRenderer();
  const w = new World(r);
  const mesh = { name: 'TestCube', builtin: 'cube' };
  const a = w.spawn(mesh);
  w.spawn(mesh);
  w.set(a, { visible: false });
  w.sync();
  assert.equal(r.batches[0].activeCount, 1);
  assert.equal(w.count, 2);
  w.set(a, { visible: true });
  w.sync();
  assert.equal(r.batches[0].activeCount, 2);
});

test('world: instance data has the right transform and color', () => {
  const r = fakeRenderer();
  const w = new World(r);
  w.spawn({ name: 'TestCube', builtin: 'cube' }, { at: [3, 4, 5], scale: 2, color: 0xff8000 });
  w.sync();
  const d = r.batches[0].data;
  // Row 0..2 = rotation-scale (identity * 2), translation in the 4th column.
  assert.ok(approx(d[0], 2) && approx(d[5], 2) && approx(d[10], 2));
  assert.deepEqual([d[3], d[7], d[11]], [3, 4, 5]);
  assert.ok(approx(d[12], 1) && approx(d[13], 128 / 255) && approx(d[14], 0) && approx(d[15], 1));
});


test('world: entities batch by material and can change material without losing instances', () => {
  const r = fakeRenderer();
  const w = new World(r);
  const mesh = { name: 'TestCube', builtin: 'cube' };
  const red = {};
  const blue = {};
  const a = w.spawn(mesh, { material: red });
  const b = w.spawn(mesh, { material: red });
  const c = w.spawn(mesh, { material: blue });
  assert.equal(r.batches.length, 2);
  assert.deepEqual(r.batches.map((batch) => batch.entities.length), [2, 1]);
  w.set(a, { material: blue });
  assert.deepEqual(r.batches.map((batch) => batch.entities.length), [1, 2]);
  w.sync();
  assert.equal(r.batches[0].activeCount, 1);
  assert.equal(r.batches[1].activeCount, 2);
  assert.equal(w.count, 3);
  w.destroy(b);
  w.sync();
  assert.equal(r.batches[0].activeCount, 0);
  assert.equal(r.batches[1].activeCount, 2);
  assert.ok([a, c].every((id) => id >= 0));
});
