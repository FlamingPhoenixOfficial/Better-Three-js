// Tests for camera math and frustum culling planes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mat4Perspective, mat4LookAt, mat4Multiply, frustumPlanes, quatFromEuler, quatRotate,
} from '../dist/index.js';

test('frustum planes keep points in view and reject points outside', () => {
  const view = mat4LookAt([0, 0, 10], [0, 0, 0]);
  const proj = mat4Perspective(Math.PI / 3, 16 / 9, 0.1, 100);
  const vp = mat4Multiply(proj, view);
  const planes = frustumPlanes(vp);
  const inside = (p) => {
    for (let i = 0; i < 6; i++) {
      const d = planes[i * 4] * p[0] + planes[i * 4 + 1] * p[1] + planes[i * 4 + 2] * p[2] + planes[i * 4 + 3];
      if (d < 0) return false;
    }
    return true;
  };
  assert.equal(inside([0, 0, 0]), true, 'origin is in view');
  assert.equal(inside([0, 0, 5]), true, 'near the camera is in view');
  assert.equal(inside([0, 0, 10.5]), false, 'behind the camera is rejected');
  assert.equal(inside([100, 0, 0]), false, 'far to the right is rejected');
  assert.equal(inside([0, 100, 0]), false, 'far up is rejected');
  assert.equal(inside([0, 0, -200]), false, 'past the far plane is rejected');
});

test('quaternions: yaw rotation turns +X into -Z', () => {
  const q = quatFromEuler(0, Math.PI / 2, 0);
  const v = quatRotate(q, 1, 0, 0);
  assert.ok(Math.abs(v[0]) < 1e-6 && Math.abs(v[2] + 1) < 1e-6, `got ${v}`);
});
