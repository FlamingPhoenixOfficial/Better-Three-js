import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tween, TweenManager, easing } from '../dist/animation.js';
import { aabbOverlap3D, pointInAabb3D, raycastAabb, raycastSphere } from '../dist/spatial.js';

test('tween interpolates properties and completes once', () => {
  const target = { x: 0, y: 4 };
  let completed = 0;
  const tween = new Tween(target, { x: 10 }, { duration: 2, easing: easing.inOutQuad, onComplete: () => completed++ });
  assert.equal(tween.update(1), false);
  assert.equal(target.x, 5);
  assert.equal(target.y, 4);
  assert.equal(tween.update(1), true);
  assert.equal(target.x, 10);
  assert.equal(completed, 1);
  assert.equal(tween.update(1), true);
  assert.equal(completed, 1);
});

test('tween supports delay, repeat and yoyo', () => {
  const target = { x: 0 };
  const tween = new Tween(target, { x: 10 }, { duration: 1, delay: 0.5, repeat: 1, yoyo: true });
  tween.update(0.5);
  assert.equal(target.x, 0);
  tween.update(1);
  assert.equal(target.x, 10);
  tween.update(0.5);
  assert.equal(target.x, 5);
  assert.equal(tween.update(0.5), true);
  assert.equal(target.x, 0);
});

test('tween manager removes completed and cancelled tweens', () => {
  const manager = new TweenManager();
  const target = { x: 0 };
  const tween = manager.add(target, { x: 1 }, { duration: 1 });
  assert.equal(manager.size, 1);
  tween.cancel();
  manager.update(1);
  assert.equal(manager.size, 0);
  manager.add(target, { x: 2 }, { duration: 1 });
  manager.update(1);
  assert.equal(target.x, 2);
  assert.equal(manager.size, 0);
});

test('tween validates timing and values', () => {
  assert.throws(() => new Tween({ x: 0 }, { x: 1 }, { duration: 0 }), RangeError);
  assert.throws(() => new Tween({ x: NaN }, { x: 1 }, { duration: 1 }), TypeError);
  assert.throws(() => new Tween({ x: 0 }, { x: 1 }, { duration: 1 }).update(-1), RangeError);
});

test('3D AABB and point queries include boundaries', () => {
  assert.equal(aabbOverlap3D([0, 0, 0], [1, 1, 1], [1, 1, 1], [2, 2, 2]), true);
  assert.equal(aabbOverlap3D([0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]), false);
  assert.equal(pointInAabb3D([1, 0.5, 0], [0, 0, 0], [1, 1, 1]), true);
  assert.equal(pointInAabb3D([2, 0.5, 0], [0, 0, 0], [1, 1, 1]), false);
});

test('ray/AABB handles parallel axes, inside origins and distance limits', () => {
  assert.deepEqual(raycastAabb([-2, 0.5, 0.5], [2, 0, 0], [0, 0, 0], [1, 1, 1]), {
    distance: 1, point: [0, 0.5, 0.5],
  });
  assert.deepEqual(raycastAabb([0.5, 0.5, 0.5], [1, 0, 0], [0, 0, 0], [1, 1, 1]), {
    distance: 0, point: [0.5, 0.5, 0.5],
  });
  assert.equal(raycastAabb([-2, 2, 0], [1, 0, 0], [0, 0, 0], [1, 1, 1]), null);
  assert.equal(raycastAabb([-2, 0.5, 0.5], [1, 0, 0], [0, 0, 0], [1, 1, 1], 1), null);
});

test('ray/sphere finds nearest forward intersection', () => {
  assert.deepEqual(raycastSphere([-3, 0, 0], [2, 0, 0], [0, 0, 0], 1), {
    distance: 1, point: [-1, 0, 0],
  });
  assert.equal(raycastSphere([-3, 2, 0], [1, 0, 0], [0, 0, 0], 1), null);
  assert.equal(raycastSphere([0, 0, 0], [1, 0, 0], [0, 0, 0], 1)?.distance, 1);
});
