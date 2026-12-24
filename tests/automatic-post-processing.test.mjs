globalThis.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 };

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
