// Tests for the VFX emitter CPU logic: option packing, spawn budget, readback
// and dispose. Uses a fake GPU device, so no GPU is needed.

import { test } from 'node:test';
import assert from 'node:assert/strict';

// WebGPU constants are globals in the browser, not in Node.
globalThis.GPUBufferUsage = {
  MAP_READ: 1, COPY_SRC: 2, COPY_DST: 4, QUERY_RESOLVE: 8, INDEX: 16,
  VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
};
globalThis.GPUMapMode = { READ: 1 };

const { Vfx } = await import('../dist/index.js');

function fakeGpu() {
  const buffers = [];
  const bindGroups = [];
  const dispatches = [];
  const copies = [];
  const device = {
    limits: {
      maxStorageBufferBindingSize: 128 * 1024 * 1024,
      maxComputeWorkgroupsPerDimension: 65535,
    },
    createBuffer(desc) {
      const buf = {
        desc,
        data: new Uint8Array(desc.size),
        destroyed: false,
        destroy() { buf.destroyed = true; },
        mapAsync() { return Promise.resolve(); },
        getMappedRange() {
          const view = new Uint32Array([6, 3, 0, 0]);
          return view.buffer;
        },
        unmap() {},
      };
      buffers.push(buf);
      return buf;
    },
    createBindGroup(desc) {
      const bg = { layout: desc.layout, entries: desc.entries };
      bindGroups.push(bg);
      return bg;
    },
    createCommandEncoder() {
      return { clearBuffer(buffer) { buffer.data.fill(0); }, finish() { return {}; } };
    },
    queue: {
      submit() {},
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
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups(n) { dispatches.push(n); },
        end() {},
      };
    },
    copyBufferToBuffer(src, srcOffset, dst, dstOffset, size) {
      dst.data.set(src.data.subarray(srcOffset, srcOffset + size), dstOffset);
      copies.push({ src, dst, size });
    },
  };
  return { device, encoder, buffers, bindGroups, dispatches, copies };
}

function hostFor(gpu, removed = []) {
  return {
    device: gpu.device,
    simLayout: {},
    emitterLayout: {},
    cameraBind: {},
    cameraBuffer: {},
    glowTexture: { id: 0, gpu: { createView: () => ({ glow: true }) } },
    vfxSampler: {},
    simPipeline: {},
    pipelines: { add: {}, alpha: {} },
    sortLayout: {},
    sortClearPipeline: {},
    sortRangePipeline: {},
    sortCountPipeline: {},
    sortScanPipeline: {},
    sortScatterPipeline: {},
    sortGatherPipeline: {},
    remove: (v) => removed.push(v),
  };
}

function uniformOf(gpu) {
  const buf = gpu.buffers.find((b) => (b.desc.usage & GPUBufferUsage.UNIFORM) !== 0);
  return {
    f32: new Float32Array(buf.data.buffer, buf.data.byteOffset, 40),
    u32: new Uint32Array(buf.data.buffer, buf.data.byteOffset, 40),
  };
}

const approx = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('vfx: default rate fills the emitter over one average lifetime', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 1000, life: [1, 3] });
  assert.equal(v.max, 1000);
  assert.equal(v.blend, 'add');
  assert.ok(approx(v.rate, 500), `rate was ${v.rate}`);
  v.simulate(gpu.encoder, 0.01);
  const u = uniformOf(gpu);
  assert.equal(u.u32[28], 5); // budget = floor(500 * 0.01)
  assert.equal(u.u32[29], 1000); // capacity
  assert.equal(u.u32[30], 1); // frame counter
  assert.deepEqual(gpu.dispatches, [Math.ceil(1000 / 64)]);
});

test('vfx: max is clamped to the device storage binding limit', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 50_000_000 });
  assert.equal(v.max, Math.floor((128 * 1024 * 1024) / 48));
});

test('vfx: options pack into the emitter uniform', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), {
    max: 100, at: [1, 2, 3], spread: 4, velocity: [0, 5, 0], speed: 2,
    gravity: [0, -9, 0], drag: 0.5, life: [0.5, 1.5], size: [0.4, 0.1],
    color: 0xff8000, colorEnd: [1, 0, 0, 0], intensity: 2,
  });
  v.simulate(gpu.encoder, 0.1);
  const f = uniformOf(gpu).f32;
  assert.deepEqual([f[0], f[1], f[2], f[3]], [1, 2, 3, 4]);
  assert.deepEqual([f[4], f[5], f[6], f[7]], [0, 5, 0, 2]);
  assert.deepEqual([f[8], f[9], f[10], f[11]], [0, -9, 0, 0.5]);
  assert.ok(approx(f[12], 0.5) && approx(f[13], 1.5) && approx(f[14], 0.4) && approx(f[15], 0.1));
  assert.ok(approx(f[16], 1) && approx(f[17], 128 / 255) && approx(f[18], 0) && approx(f[19], 1));
  assert.deepEqual([f[20], f[21], f[22], f[23]], [1, 0, 0, 0]);
  assert.ok(approx(f[24], 0.1) && f[25] === 2);
});

test('vfx: burst and rate share one spawn budget', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 1000, life: 1, rate: 30 });
  v.burst(10);
  v.simulate(gpu.encoder, 0.1); // 10 burst + 3 from rate
  assert.equal(uniformOf(gpu).u32[28], 13);
  v.simulate(gpu.encoder, 0.01); // 0.3 left over: no spawn yet
  assert.equal(uniformOf(gpu).u32[28], 0);
  v.simulate(gpu.encoder, 0.02); // 0.3 + 0.6 = 0.9
  assert.equal(uniformOf(gpu).u32[28], 0);
  v.simulate(gpu.encoder, 0.01); // 0.9 + 0.3 = 1.2 -> 1
  assert.equal(uniformOf(gpu).u32[28], 1);
  v.set({ active: false });
  v.simulate(gpu.encoder, 1);
  assert.equal(uniformOf(gpu).u32[28], 0);
});

test('vfx: auto rate follows life, an explicit rate stays fixed', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 100 });
  v.set({ life: 2 });
  assert.ok(approx(v.rate, 50));
  v.set({ rate: 7 });
  v.set({ life: 4, size: 2 });
  assert.equal(v.rate, 7);
  v.set({ blend: 'alpha', intensity: 3 });
  assert.equal(v.blend, 'alpha');
  assert.equal(v.intensity, 3);
});

test('vfx: sort option adds the bucket sort passes', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 4, sort: true });
  assert.equal(v.sort, true);
  assert.equal(v.max, 4);
  v.simulate(gpu.encoder, 0.1);
  // 1 simulate + clear (8 groups for 2048 buckets) + range + count + scan + scatter + gather.
  assert.deepEqual(gpu.dispatches, [1, 8, 1, 1, 1, 1, 1]);
  assert.equal(uniformOf(gpu).u32[31], 0);
  assert.ok(gpu.buffers.find((b) => b.desc.size === 2048 * 4), 'bucket buffer missing');
  assert.ok(gpu.buffers.find((b) => b.desc.size === 8), 'range buffer missing');
  assert.ok(gpu.buffers.find((b) => b.desc.size === 4 * 4), 'sorted buffer missing');
});

test('vfx: sorted emitters use the same max limit as normal emitters', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 50_000_000, sort: true });
  assert.equal(v.max, Math.floor((128 * 1024 * 1024) / 48));
});

test('vfx: sprite texture defaults to the glow texture and can be changed', () => {
  const gpu = fakeGpu();
  const host = hostFor(gpu);
  const v = new Vfx(host, { max: 10 });
  assert.equal(v.texture, host.glowTexture);
  const first = gpu.bindGroups.at(-1);
  assert.equal(first.entries.find((e) => e.binding === 3).resource.glow, true);
  const custom = { id: 5, gpu: { createView: () => ({ custom: true }) } };
  const before = gpu.bindGroups.length;
  v.set({ texture: custom });
  assert.equal(v.texture, custom);
  assert.equal(gpu.bindGroups.length, before + 1);
  const second = gpu.bindGroups.at(-1);
  assert.equal(second.entries.find((e) => e.binding === 3).resource.custom, true);
  v.set({ texture: custom }); // same texture: no new bind group
  assert.equal(gpu.bindGroups.length, before + 1);
});

test('vfx: readback updates live count and dispose frees buffers', async () => {
  const gpu = fakeGpu();
  const removed = [];
  const v = new Vfx(hostFor(gpu, removed), { max: 10, rate: 100 });
  v.simulate(gpu.encoder, 0.1);
  assert.equal(gpu.copies.length, 1);
  v.afterSubmit();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(v.live, 3);
  v.clear();
  assert.equal(v.live, 0);
  v.dispose();
  assert.equal(removed.length, 1);
  const pass = { setPipeline() {}, setBindGroup() {}, drawIndirect() {} };
  assert.equal(v.draw(pass), false);
  assert.ok(gpu.buffers.every((b) => b.destroyed));
});

test('vfx: rotation, spin and turbulence pack into extended uniforms', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), {
    max: 64, rotation: [-1.25, 2.5], spin: 3.75, turbulence: 0.8,
  });
  v.simulate(gpu.encoder, 1 / 60);
  const f = uniformOf(gpu).f32;
  assert.equal(f[32], 3.75);
  assert.ok(approx(f[33], 0.8));
  assert.equal(f[34], -1.25);
  assert.equal(f[35], 2.5);
  v.set({ rotation: 0.5, spin: -2, turbulence: 0 });
  v.simulate(gpu.encoder, 1 / 60);
  assert.equal(f[32], -2);
  assert.equal(f[33], 0);
  assert.equal(f[34], 0.5);
  assert.equal(f[35], 0.5);
});

test('vfx: spawn shapes and cone angle pack into the GPU uniform', () => {
  const gpu = fakeGpu();
  const v = new Vfx(hostFor(gpu), { max: 128, shape: 'cone', coneAngle: Math.PI / 4 });
  v.simulate(gpu.encoder, 1 / 60);
  const f = uniformOf(gpu).f32;
  assert.equal(f[36], 2);
  assert.ok(approx(f[37], Math.PI / 4));
  v.set({ shape: 'box' });
  v.simulate(gpu.encoder, 1 / 60);
  assert.equal(f[36], 1);
  v.set({ shape: 'sphere', coneAngle: 10 });
  v.simulate(gpu.encoder, 1 / 60);
  assert.equal(f[36], 0);
  assert.ok(approx(f[37], Math.PI));
});
