import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld3D } from '../dist/collision.js';

test('detects sphere-sphere overlap and returns a unit normal', () => {
  const world = new CollisionWorld3D();
  const a = world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 1 } });
  const b = world.add({ position: [1.5, 0, 0], shape: { type: 'sphere', radius: 1 } });
  const [hit] = world.detect();
  assert.equal(hit.colliderA, a);
  assert.equal(hit.colliderB, b);
  assert.deepEqual(hit.normal, [1, 0, 0]);
  assert.equal(hit.penetration, 0.5);
  assert.equal(world.detect().length, 1);
});

test('detects box-box and sphere-box contacts, including reversed order', () => {
  const world = new CollisionWorld3D();
  world.add({ position: [0, 0, 0], shape: { type: 'box', halfExtents: [1, 1, 1] } });
  world.add({ position: [1.5, 0, 0], shape: { type: 'box', halfExtents: [1, 1, 1] } });
  const boxContact = world.detect()[0];
  assert.equal(boxContact.normal[0], 1);
  assert.equal(boxContact.penetration, 0.5);

  world.clear();
  const box = world.add({ position: [0, 0, 0], shape: { type: 'box', halfExtents: [1, 1, 1] } });
  const sphere = world.add({ position: [1.5, 0, 0], shape: { type: 'sphere', radius: 1 } });
  const contact = world.detect()[0];
  assert.equal(contact.colliderA, box);
  assert.equal(contact.colliderB, sphere);
  assert.equal(contact.normal[0], 1);
  assert.equal(contact.penetration, 0.5);
});

test('sphere fully inside a box selects an outward-separation normal', () => {\n  const world = new CollisionWorld3D();\n  world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 0.5 } });\n  world.add({ position: [0, 0, 0], shape: { type: 'box', halfExtents: [1, 1, 1] } });\n  const [contact] = world.detect();\n  assert.equal(contact.normal[0], 1);\n  assert.equal(contact.penetration, 1.5);\n});\n\ntest('collision masks require mutual layer acceptance', () => {
  const world = new CollisionWorld3D();
  world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 1 }, layer: 1, mask: 2 });
  world.add({ position: [0.5, 0, 0], shape: { type: 'sphere', radius: 1 }, layer: 2, mask: 4 });
  assert.equal(world.detect().length, 0);
  world.setFilter(2, 2, 1);
  assert.equal(world.detect().length, 1);
});

test('updates and removes colliders without exposing mutable internal state', () => {
  const world = new CollisionWorld3D();
  const id = world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 1 } });
  const snapshot = world.get(id);
  snapshot.position[0] = 100;
  world.setPosition(id, [5, 0, 0]);
  assert.deepEqual(world.get(id).position, [5, 0, 0]);
  world.setShape(id, { type: 'box', halfExtents: [2, 1, 1] });
  assert.equal(world.get(id).shape.type, 'box');
  assert.equal(world.remove(id), true);
  assert.equal(world.remove(id), false);
  assert.throws(() => world.setPosition(id, [0, 0, 0]), /Unknown collider/);
});

test('validates shapes, transforms, layers, and masks', () => {
  const world = new CollisionWorld3D();
  assert.throws(() => world.add({ position: [0, NaN, 0], shape: { type: 'sphere', radius: 1 } }), TypeError);
  assert.throws(() => world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 0 } }), RangeError);
  assert.throws(() => world.add({ position: [0, 0, 0], shape: { type: 'box', halfExtents: [1, -1, 1] } }), RangeError);
  assert.throws(() => world.add({ position: [0, 0, 0], shape: { type: 'sphere', radius: 1 }, layer: -1 }), RangeError);
});
