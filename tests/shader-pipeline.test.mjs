import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createFullscreenPipeline } = await import('../dist/shaders.js');

test('fullscreen pipeline compiles fragment and toolkit vertex stages', async () => {
  const modules = [];
  let descriptor;
  const device = {
    createShaderModule({ code, label }) {
      const module = { code, label, async getCompilationInfo() { return { messages: [] }; } };
      modules.push(module);
      return module;
    },
    async createRenderPipelineAsync(value) { descriptor = value; return { pipeline: true }; },
  };
  const result = await createFullscreenPipeline(device, '@fragment fn fs() -> @location(0) vec4f { return vec4f(1.0); }', { format: 'rgba8unorm' });
  assert.deepEqual(result, { pipeline: true });
  assert.equal(modules.length, 1);
  assert.match(modules[0].code, /b3FullscreenVertex/);
  assert.match(modules[0].code, /fn fs/);
  assert.equal(descriptor.layout, 'auto');
  assert.equal(descriptor.vertex.entryPoint, 'b3FullscreenVertex');
  assert.equal(descriptor.fragment.entryPoint, 'fs');
  assert.equal(descriptor.fragment.targets[0].format, 'rgba8unorm');
});

test('fullscreen pipeline rejects missing target format before WebGPU calls', async () => {
  let called = false;
  const device = { createShaderModule() { called = true; } };
  await assert.rejects(createFullscreenPipeline(device, 'shader', { format: '' }), /GPUTextureFormat/);
  assert.equal(called, false);
});
