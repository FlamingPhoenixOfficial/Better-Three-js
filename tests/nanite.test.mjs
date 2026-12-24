// Tests for the Nanite-style virtual geometry system: CPU cluster/LOD builder
// and the GPU-facing Nanite class with a fake device (no GPU needed).

import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.GPUBufferUsage = {
  MAP_READ: 1, COPY_SRC: 2, COPY_DST: 4, QUERY_RESOLVE: 8, INDEX: 16,
  VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
};

const { buildNaniteMesh, Nanite, Sphere } = await import('../dist/index.js');

// Dense procedural sphere: interleaved position, normal, uv (8 floats).
function denseSphere(segments, rings) {
  const verts = [];
  const idx = [];
  for (let r = 0; r <= rings; r++) {
    const theta = (r / rings) * Math.PI;
    const y = Math.cos(theta);
    const rad = Math.sin(theta);
    for (let s = 0; s <= segments; s++) {
      const phi = (s / segments) * Math.PI * 2;
      const x = Math.cos(phi) * rad;
      const z = Math.sin(phi) * rad;
      verts.push(x, y, z, x, y, z, s / segments, r / rings);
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
  return { vertices: new Float32Array(verts), indices: new Uint32Array(idx), radius: 1 };
}

test('nanite builder: clusters cover every triangle and stay inside the size limit', () => {
  const geo = denseSphere(24, 16); // 768 triangles
  const data = buildNaniteMesh(geo, { clusterSize: 32, levels: 3 });
  assert.equal(data.triangles, 768);
  assert.ok(data.lodCount >= 2 && data.lodCount <= 3);
  assert.equal(data.clusters.length, data.clusterCount * 12);
  assert.ok(data.clusterCount > 0);
  const vertexCount = data.vertices.length / 8;
  let totalIndices = 0;
  let perLevel = new Map();
  for (let c = 0; c < data.clusterCount; c++) {
    const o = c * 12;
    const radius = data.clusters[o + 3];
    const err = data.clusters[o + 4];
    const indexOffset = new Uint32Array(data.clusters.buffer, data.clusters.byteOffset + (o + 5) * 4, 1)[0];
    const indexCount = new Uint32Array(data.clusters.buffer, data.clusters.byteOffset + (o + 6) * 4, 1)[0];
    const level = new Uint32Array(data.clusters.buffer, data.clusters.byteOffset + (o + 7) * 4, 1)[0];
    assert.ok(indexCount > 0 && indexCount % 3 === 0);
    assert.ok(indexCount <= 32 * 3, `cluster ${c} has ${indexCount} indices`);
    assert.ok(radius > 0);
    assert.ok(err >= 0);
    assert.ok(indexOffset + indexCount <= data.indices.length);
    for (let i = 0; i < indexCount; i++) {
      assert.ok(data.indices[indexOffset + i] < vertexCount);
    }
    totalIndices += indexCount;
    perLevel.set(level, (perLevel.get(level) ?? 0) + indexCount / 3);
  }
  assert.equal(totalIndices, data.indices.length);
  // Level 0 clusters hold the source triangles, split across clusters.
  assert.equal(perLevel.get(0), data.lodTriangles[0]);
  // Every LOD level gets clusters.
  for (let l = 0; l < data.lodCount; l++) assert.ok(perLevel.get(l) > 0, `level ${l} has clusters`);
});

test('nanite builder: LOD chain gets coarser and errors grow from zero', () => {
  const geo = denseSphere(32, 24); // 1536 triangles
  const data = buildNaniteMesh(geo, { clusterSize: 48, levels: 4, ratio: 0.5 });
  assert.ok(data.lodCount >= 3, `lodCount ${data.lodCount}`);
  assert.equal(data.lodTriangles[0], 1536);
  for (let l = 1; l < data.lodCount; l++) {
    assert.ok(data.lodTriangles[l] < data.lodTriangles[l - 1], `level ${l} not coarser`);
    assert.ok(data.lodErrors[l] > data.lodErrors[l - 1], `level ${l} error did not grow`);
  }
  assert.equal(data.lodErrors[0], 0);
  for (let l = data.lodCount; l < 8; l++) assert.equal(data.lodErrors[l], 0);
});

test('nanite builder: single level keeps the full mesh in clusters', () => {
  const geo = denseSphere(8, 6); // 96 triangles
  const data = buildNaniteMesh(geo, { clusterSize: 64, levels: 1 });
  assert.equal(data.lodCount, 1);
  assert.equal(data.clusterCount, 2); // 64 + 32 triangles
  assert.equal(data.lodTriangles[0], 96);
  assert.equal(data.lodErrors[1], 0);
});

test('nanite builder: rejects bad geometry and options', () => {
  assert.throws(() => buildNaniteMesh({ vertices: new Float32Array(8), indices: new Uint32Array([0, 0, 0]), radius: 1 }), /vertices/);
  const ok = denseSphere(4, 3);
  assert.throws(() => buildNaniteMesh({ ...ok, indices: new Uint32Array([0, 1]) }), /indices/);
  assert.throws(() => buildNaniteMesh({ ...ok, indices: new Uint32Array([0, 1, 999999]) }), /out of range/);
  assert.throws(() => buildNaniteMesh(ok, { clusterSize: 4 }), RangeError);
  assert.throws(() => buildNaniteMesh(ok, { clusterSize: 512 }), RangeError);
});

function fakeGpu() {
  const buffers = [];
  const bindGroups = [];
  const dispatches = [];
  const device = {
    createBuffer(desc) {
      const buf = {
        desc,
        data: new Uint8Array(desc.size),
        destroyed: false,
        destroy() { buf.destroyed = true; },
      };
      buffers.push(buf);
      return buf;
    },
    createBindGroup(desc) {
      const bg = { layout: desc.layout, entries: desc.entries };
      bindGroups.push(bg);
      return bg;
    },
    queue: {
      writeBuffer(buffer, offset, data) {
        const bytes = data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        buffer.data.set(bytes, offset);
      },
    },
  };
  const encoder = {
    beginComputePass() {
      return {
        setPipeline(p) { this.pipeline = p; },
        setBindGroup(i, bg) { this['bind' + i] = bg; },
        dispatchWorkgroups(n) { dispatches.push({ n, pipeline: this.pipeline, bind1: this.bind1 }); },
        end() {},
      };
    },
  };
  return { device, encoder, buffers, bindGroups, dispatches };
}

function hostFor(gpu, removed = []) {
  const host = {
    device: gpu.device,
    cullLayout: { name: 'cull' },
    drawLayout: { name: 'draw' },
    cullCameraBind: { name: 'cull-camera' },
    drawCameraBind: { name: 'draw-camera' },
    cullPipeline: { name: 'cull-pipeline' },
    drawPipeline: { name: 'draw-pipeline' },
    screenScale: () => 700,
    remove: (n) => removed.push(n),
  };
  return host;
}

function bufferOf(gpu, label) {
  return gpu.buffers.find((b) => b.desc.label === label);
}

test('nanite: simulate writes transform/LOD params, resets args and dispatches once', () => {
  const gpu = fakeGpu();
  const n = new Nanite(hostFor(gpu), Sphere, { clusterSize: 64, levels: 2, at: [1, 2, 3], scale: 2, color: 0xff0000, errorThreshold: 4 });
  assert.equal(n.triangles, 768);
  assert.ok(n.clusterCount > Math.ceil(768 / 64)); // clusters from every LOD level
  n.simulate(gpu.encoder);
  const params = bufferOf(gpu, 'nanite-params');
  const f = new Float32Array(params.data.buffer, params.data.byteOffset, 32);
  const u = new Uint32Array(params.data.buffer, params.data.byteOffset, 32);
  // Translation lives in the w slots of the three matrix rows.
  assert.deepEqual([f[3], f[7], f[11]], [1, 2, 3]);
  assert.deepEqual([u[12], u[13], u[14], u[15]], [0x3f800000, 0, 0, 0x3f800000]); // red, alpha 1
  assert.equal(f[16], 700); // screen scale from the host
  assert.equal(f[17], 4); // error threshold
  assert.equal(u[18], n.clusterCount);
  assert.equal(u[19], n.lodCount);
  assert.equal(f[20], 0); // level 0 error
  assert.ok(f[21] > 0); // level 1 error
  const args = bufferOf(gpu, 'nanite-args');
  const a = new Uint32Array(args.data.buffer, args.data.byteOffset, 5);
  assert.equal(a[0], 64 * 3); // vertex count per cluster instance
  assert.equal(a[1], 0);
  assert.equal(gpu.dispatches.length, 1);
  assert.equal(gpu.dispatches[0].n, Math.ceil(n.clusterCount / 64));
  assert.equal(gpu.dispatches[0].pipeline.name, 'cull-pipeline');
  assert.deepEqual(gpu.dispatches[0].bind1, { layout: { name: 'cull' }, entries: gpu.bindGroups[0].entries });
  // Hidden objects do not dispatch.
  n.set({ visible: false });
  n.simulate(gpu.encoder);
  assert.equal(gpu.dispatches.length, 1);
});

test('nanite: draw issues one indirect call with storage bindings and dispose cleans up', () => {
  const gpu = fakeGpu();
  const removed = [];
  const n = new Nanite(hostFor(gpu, removed), Sphere, { clusterSize: 64, levels: 2 });
  const calls = [];
  const pass = {
    setPipeline(p) { calls.push(['pipeline', p]); },
    setBindGroup(i, bg) { calls.push(['bind', i, bg]); },
    drawIndirect(buffer, offset) { calls.push(['indirect', buffer, offset]); },
  };
  assert.equal(n.draw(pass), true);
  assert.equal(calls[0][1].name, 'draw-pipeline');
  assert.deepEqual(calls[1][2], { name: 'draw-camera' });
  assert.equal(calls[2][2].layout.name, 'draw');
  assert.equal(calls[2][2].entries.length, 5);
  const indirect = calls[3];
  assert.equal(indirect[0], 'indirect');
  assert.equal(indirect[1].desc.label, 'nanite-args');
  assert.ok((indirect[1].desc.usage & GPUBufferUsage.INDIRECT) !== 0);
  // Transform update applies.
  n.set({ at: [0, 5, 0], visible: true });
  n.simulate(gpu.encoder);
  const params = bufferOf(gpu, 'nanite-params');
  const f = new Float32Array(params.data.buffer, params.data.byteOffset, 32);
  assert.deepEqual([f[3], f[7], f[11]], [0, 5, 0]);
  // Dispose destroys buffers, removes from the renderer list, and stops drawing.
  n.dispose();
  assert.deepEqual(removed, [n]);
  for (const label of ['nanite-vertices', 'nanite-indices', 'nanite-clusters', 'nanite-visible', 'nanite-args', 'nanite-params']) {
    assert.equal(bufferOf(gpu, label).destroyed, true, `${label} not destroyed`);
  }
  assert.equal(n.draw(pass), false);
  n.simulate(gpu.encoder);
  n.dispose(); // second dispose is a no-op
  assert.equal(removed.length, 1);
});

test('nanite: defaults work with the built-in sphere mesh', () => {
  const gpu = fakeGpu();
  const n = new Nanite(hostFor(gpu), Sphere);
  assert.equal(n.triangles, 768); // 24 x 16 segments
  assert.equal(n.radius, 0.5);
  assert.equal(n.clusterSize, 64);
  assert.ok(n.lodCount >= 2 && n.lodCount <= 4);
  assert.ok(n.clusterCount >= n.lodCount);
});
