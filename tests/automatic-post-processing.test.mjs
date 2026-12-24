globalThis.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 };
globalThis.GPUTextureUsage ??= { TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 };

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutomaticPostProcessing } from '../dist/automatic-post-processing.js';

function fakeDevice() {
  const calls = [];
  const device = {
    queue: { writeBuffer(...args) { calls.push(['writeBuffer', ...args]); } },
    createSampler(descriptor) { return { descriptor }; },
    createBuffer(descriptor) { return { descriptor, destroy() { calls.push(['destroyBuffer']); } }; },
    createShaderModule({ code }) {
      calls.push(['shader', code]);
      return { async getCompilationInfo() { return { messages: [] }; } };
    },
    async createRenderPipelineAsync(descriptor) {
      const pipeline = {
        descriptor,
        getBindGroupLayout() { return {}; },
      };
      calls.push(['pipeline', descriptor]);
      return pipeline;
    },
    createBindGroup(descriptor) { calls.push(['bindGroup', descriptor]); return {}; },
    createTexture(descriptor) {
      calls.push(['texture', descriptor]);
      return {
        descriptor,
        createView() { return { descriptor }; },
        destroy() { calls.push(['destroyTexture', descriptor.label]); },
      };
    },
  };
  return { device, calls };
}

test('automatic post-processing is disabled until explicitly configured', () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  assert.equal(stack.enabled, false);
  assert.equal(stack.options.enabled, false);

  const sequence = [];
  const encoder = {
    beginRenderPass() {
      sequence.push('begin');
      throw new Error('disabled post-processing must not encode a pass');
    },
  };
  stack.encode(encoder, {}, {});
  assert.deepEqual(sequence, []);
  assert.equal(calls.filter((call) => call[0] === 'pipeline').length, 0);
  stack.destroy();
});

test('automatic post-processing validates configuration and compiles once', async () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await assert.rejects(stack.configure({ exposure: 0 }), /exposure/);
  await stack.configure({ toneMapping: 'aces', exposure: 1.25, vignette: 0.2 });
  await stack.configure({ toneMapping: 'none', exposure: 0.9 });
  assert.equal(calls.filter((call) => call[0] === 'pipeline').length, 1);
  assert.equal(stack.options.toneMapping, 'none');
  assert.equal(stack.options.exposure, 0.9);
  assert.equal(stack.enabled, true);
  stack.destroy();
});

test('automatic post-processing encodes a final fullscreen composite', async () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await stack.configure({ vignette: 0.15 });
  const sequence = [];
  const encoder = {
    beginRenderPass(descriptor) {
      sequence.push(['begin', descriptor]);
      return {
        setPipeline(value) { sequence.push(['pipeline', value]); },
        setBindGroup(index, value) { sequence.push(['bindGroup', index, value]); },
        draw(count) { sequence.push(['draw', count]); },
        end() { sequence.push(['end']); },
      };
    },
  };
  const source = {};
  const target = {};
  stack.encode(encoder, source, target);
  assert.equal(sequence[0][1].colorAttachments[0].view, target);
  assert.equal(calls.filter((call) => call[0] === 'bindGroup').length, 1);
  assert.deepEqual(sequence.map((call) => call[0]), ['begin', 'pipeline', 'bindGroup', 'draw', 'end']);
  stack.destroy();
});

test('automatic post-processing validates bloom and depth of field options', async () => {
  const { device } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await assert.rejects(stack.configure({ bloom: { threshold: -1 } }), /Bloom threshold/);
  await assert.rejects(stack.configure({ bloom: { knee: 5 } }), /Bloom knee/);
  await assert.rejects(stack.configure({ bloom: { strength: 9 } }), /Bloom strength/);
  await assert.rejects(stack.configure({ bloom: { radius: 0 } }), /Bloom radius/);
  await assert.rejects(stack.configure({ bloom: { passes: 0 } }), /Bloom passes/);
  await assert.rejects(stack.configure({ bloom: { passes: 1.5 } }), /Bloom passes/);
  await assert.rejects(stack.configure({ bloom: 'yes' }), /Bloom must be/);
  await assert.rejects(stack.configure({ depthOfField: { focusDistance: 0 } }), /focusDistance/);
  await assert.rejects(stack.configure({ depthOfField: { focusRange: 0 } }), /focusRange/);
  await assert.rejects(stack.configure({ depthOfField: { maxBlur: 65 } }), /maxBlur/);
  await assert.rejects(stack.configure({ depthOfField: [] }), /Depth of field must be/);
  await stack.configure({ enabled: true, bloom: true, depthOfField: true });
  assert.deepEqual(stack.options.bloom, { threshold: 0.7, knee: 0.2, strength: 0.6, radius: 1.5, passes: 2 });
  assert.deepEqual(stack.options.depthOfField, { focusDistance: 10, focusRange: 6, maxBlur: 6 });
  assert.equal(stack.enabled, true);
  stack.destroy();
});

test('automatic post-processing encodes bloom threshold, blur pairs and final composite', async () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await stack.configure({ bloom: { threshold: 0.6, knee: 0.1, strength: 0.8, radius: 2, passes: 2 } });
  assert.equal(calls.filter((call) => call[0] === 'pipeline').length, 3);
  const views = [];
  const encoder = {
    beginRenderPass(descriptor) {
      views.push(descriptor.colorAttachments[0].view);
      return { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} };
    },
  };
  const source = { label: 'scene' };
  const target = { label: 'canvas' };
  stack.encode(encoder, source, target, { width: 64, height: 36 });
  // One threshold pass, two blur pairs (horizontal + vertical each), one final composite.
  assert.equal(views.length, 6);
  assert.equal(views[0].descriptor.label, 'b3-bloom-a');
  assert.deepEqual(views[0].descriptor.size, [32, 18, 1]);
  assert.equal(views[1].descriptor.label, 'b3-bloom-b');
  assert.equal(views[2].descriptor.label, 'b3-bloom-a');
  assert.equal(views[5], target);
  assert.deepEqual(calls.filter((call) => call[0] === 'texture').map((call) => call[1].label), ['b3-bloom-a', 'b3-bloom-b']);
  stack.encode(encoder, source, target, { width: 64, height: 36 });
  assert.equal(calls.filter((call) => call[0] === 'texture').length, 2, 'targets are reused for the same size');
  stack.encode(encoder, source, target, { width: 80, height: 45 });
  assert.equal(calls.filter((call) => call[0] === 'destroyTexture').length, 2, 'targets are recreated on resize');
  stack.destroy();
});

test('automatic post-processing encodes depth of field with scene depth and camera planes', async () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await stack.configure({ depthOfField: { focusDistance: 8, focusRange: 4, maxBlur: 12 } });
  assert.equal(calls.filter((call) => call[0] === 'pipeline').length, 2);
  const views = [];
  const encoder = {
    beginRenderPass(descriptor) {
      views.push(descriptor.colorAttachments[0].view);
      return { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} };
    },
  };
  const source = { label: 'scene' };
  const target = { label: 'canvas' };
  const depth = { label: 'depth' };
  assert.throws(() => stack.encode(encoder, source, target), /width and height/);
  assert.throws(() => stack.encode(encoder, source, target, { width: 100, height: 50 }), /depth/);
  assert.throws(() => stack.encode(encoder, source, target, { depth, near: 5, far: 1, width: 100, height: 50 }), /near and far/);
  stack.encode(encoder, source, target, { depth, near: 0.1, far: 200, width: 100, height: 50 });
  assert.equal(views.length, 2);
  assert.equal(views[0].descriptor.label, 'b3-dof-color');
  assert.deepEqual(views[0].descriptor.size, [100, 50, 1]);
  assert.equal(views[1], target);
  const dofWrite = calls
    .filter((call) => call[0] === 'writeBuffer' && call[3] instanceof Float32Array)
    .map((call) => call[3])
    .find((data) => data[0] === 8);
  assert.ok(dofWrite, 'depth of field uniforms are written');
  assert.equal(dofWrite[1], 4);
  assert.ok(Math.abs(dofWrite[2] - 12 * (50 / 1080)) < 1e-6);
  assert.ok(Math.abs(dofWrite[3] - 0.1) < 1e-6);
  assert.equal(dofWrite[4], 200);
  assert.equal(dofWrite[5], 100);
  assert.equal(dofWrite[6], 50);
  stack.destroy();
});

test('disabling post-processing releases the bloom and depth of field targets', async () => {
  const { device, calls } = fakeDevice();
  const stack = new AutomaticPostProcessing(device, 'bgra8unorm');
  await stack.configure({ bloom: true });
  const encoder = { beginRenderPass() { return { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }; } };
  stack.encode(encoder, {}, {}, { width: 32, height: 16 });
  assert.equal(calls.filter((call) => call[0] === 'texture').length, 2);
  await stack.configure({ enabled: false });
  assert.equal(calls.filter((call) => call[0] === 'destroyTexture').length, 2);
  stack.destroy();
});
