import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFullscreenPass,
  createComputePass,
  WGSL_BLOOM_THRESHOLD,
  WGSL_GAUSSIAN_BLUR,
  WGSL_BLOOM_COMPOSITE,
  WGSL_DEPTH_OF_FIELD,
  WGSL_SCREEN_SPACE,
} from '../dist/post-processing.js';

function fakeDevice() {
  const calls = [];
  const device = {
    createShaderModule({ code }) {
      calls.push(['shader', code]);
      return { async getCompilationInfo() { return { messages: [] }; } };
    },
    async createRenderPipelineAsync(descriptor) {
      calls.push(['renderPipeline', descriptor]);
      return { descriptor };
    },
    async createComputePipelineAsync(descriptor) {
      calls.push(['computePipeline', descriptor]);
      return { descriptor };
    },
  };
  return { device, calls };
}

test('fullscreen pass compiles and encodes a full-screen triangle', async () => {
  const { device, calls } = fakeDevice();
  const effect = await createFullscreenPass(device, '@fragment fn fs(input: B3FullscreenOut) -> @location(0) vec4f { return vec4f(1.0); }', { format: 'rgba8unorm' });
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
  const target = { id: 'target' };
  const bindGroup = { id: 'bind-group' };
  effect.encode(encoder, target, bindGroup, [0.1, 0.2, 0.3, 1]);
  assert.equal(calls.filter((call) => call[0] === 'renderPipeline').length, 1);
  assert.equal(sequence[0][1].colorAttachments[0].view, target);
  assert.deepEqual(sequence.map((call) => call[0]), ['begin', 'pipeline', 'bindGroup', 'draw', 'end']);
  assert.equal(sequence[3][1], 3);
});

test('custom compute pass compiles and dispatches validated workgroups', async () => {
  const { device, calls } = fakeDevice();
  const compute = await createComputePass(device, '@compute @workgroup_size(8) fn main() {}');
  const sequence = [];
  const encoder = {
    beginComputePass() {
      return {
        setPipeline(value) { sequence.push(['pipeline', value]); },
        setBindGroup(index, value) { sequence.push(['bindGroup', index, value]); },
        dispatchWorkgroups(x, y, z) { sequence.push(['dispatch', x, y, z]); },
        end() { sequence.push(['end']); },
      };
    },
  };
  const bindGroup = { id: 'compute-bind-group' };
  compute.encode(encoder, [8, 4, 1], bindGroup);
  assert.equal(calls.filter((call) => call[0] === 'computePipeline').length, 1);
  assert.deepEqual(sequence.map((call) => call[0]), ['pipeline', 'bindGroup', 'dispatch', 'end']);
  assert.deepEqual(sequence[2].slice(1), [8, 4, 1]);
  assert.throws(() => compute.encode(encoder, [8, 0, 1]), /positive integers/);
});

test('built-in post-processing WGSL covers bloom, blur, depth of field and screen-space effects', () => {
  assert.match(WGSL_BLOOM_THRESHOLD, /threshold/);
  assert.match(WGSL_GAUSSIAN_BLUR, /direction/);
  assert.match(WGSL_BLOOM_COMPOSITE, /bloomTexture/);
  assert.match(WGSL_DEPTH_OF_FIELD, /depthTexture/);
  assert.match(WGSL_SCREEN_SPACE, /vignette/);
});
