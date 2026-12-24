import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MaterialSystem } from '../dist/materials.js';

globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
globalThis.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 };

function fakeDevice() {
  const calls = { layouts: 0, pipelines: 0, bindGroups: 0, writes: [] };
  const device = {
    queue: { writeBuffer(buffer, offset, data) { calls.writes.push({ buffer, offset, bytes: data.byteLength }); } },
    createBindGroupLayout(desc) { calls.layouts++; return { desc }; },
    createPipelineLayout(desc) { return { desc }; },
    createShaderModule({ code }) { return { code, async getCompilationInfo() { return { messages: [] }; } }; },
    async createRenderPipelineAsync(desc) { calls.pipelines++; return { desc }; },
    createBuffer(desc) { return { desc }; },
    createBindGroup(desc) { calls.bindGroups++; return { desc }; },
  };
  return { device, calls };
}
const code = '@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(0.0); }\n@fragment fn fs() -> @location(0) vec4f { return vec4f(1.0); }';

test('material system creates typed pipeline and uniform bind group', async () => {
  const { device, calls } = fakeDevice();
  const system = new MaterialSystem(device, 'bgra8unorm');
  const material = await system.create({ code, format: 'bgra8unorm', uniformSize: 64 });
  assert.equal(material.uniformSize, 64);
  assert.equal(material.pipeline.desc.fragment.targets[0].format, 'bgra8unorm');
  material.setUniforms(new Float32Array([1, 2, 3, 4]));
  assert.equal(calls.writes[0].bytes, 16);
  assert.equal(calls.bindGroups, 1);
});

test('material system caches compatible pipelines', async () => {
  const { device, calls } = fakeDevice();
  const system = new MaterialSystem(device, 'bgra8unorm');
  const descriptor = { code, format: 'bgra8unorm' };
  await system.create(descriptor);
  await system.create(descriptor);
  assert.equal(calls.pipelines, 1);
});

test('material system rejects duplicate or invalid resource bindings', async () => {
  const { device } = fakeDevice();
  const system = new MaterialSystem(device, 'bgra8unorm');
  await assert.rejects(system.create({ code, format: 'bgra8unorm', textures: [{ binding: 1, view: {} },], samplers: [{ binding: 1, sampler: {} }] }), /Duplicate/);
  await assert.rejects(system.create({ code, format: 'bgra8unorm', uniformSize: 8 }), /at least 16/);
});

test('material uniform writes validate alignment and bounds', async () => {
  const { device } = fakeDevice();
  const material = await new MaterialSystem(device, 'bgra8unorm').create({ code, format: 'bgra8unorm', uniformSize: 32 });
  assert.throws(() => material.setUniforms(new Uint8Array(8), 2), /multiple of 4/);
  assert.throws(() => material.setUniforms(new Uint8Array(40)), /exceeds/);
});

test('material texture and sampler slots are bound and can be replaced', async () => {
  const { device, calls } = fakeDevice();
  const textureA = { id: 'texture-a' };
  const textureB = { id: 'texture-b' };
  const sampler = { id: 'sampler' };
  const material = await new MaterialSystem(device, 'bgra8unorm').create({
    code,
    textures: [{ binding: 1, view: textureA }],
    samplers: [{ binding: 2, sampler }],
  });
  assert.equal(material.bindGroup.desc.entries.length, 3);
  const previous = material.bindGroup;
  material.setResource(1, textureB);
  assert.notEqual(material.bindGroup, previous);
  assert.equal(material.bindGroup.desc.entries.find((entry) => entry.binding === 1).resource, textureB);
  assert.equal(calls.bindGroups, 2);
});

test('material binds its pipeline and resource group to a render pass', async () => {
  const { device } = fakeDevice();
  const material = await new MaterialSystem(device, 'bgra8unorm').create({ code });
  const calls = [];
  material.bind({
    setPipeline(value) { calls.push(['pipeline', value]); },
    setBindGroup(index, value) { calls.push(['bindGroup', index, value]); },
  });
  assert.equal(calls[0][0], 'pipeline');
  assert.equal(calls[0][1], material.pipeline);
  assert.equal(calls[1][0], 'bindGroup');
  assert.equal(calls[1][1], 0);
  assert.equal(calls[1][2], material.bindGroup);
});


test('mesh material uses renderer camera and batch layouts before material resources', async () => {
  const { device } = fakeDevice();
  const system = new MaterialSystem(device, 'bgra8unorm');
  const cameraLayout = { id: 'camera-layout' };
  const batchLayout = { id: 'batch-layout' };
  const vertexLayout = { arrayStride: 32, attributes: [] };
  const material = await system.createMeshMaterial(
    { code, uniformSize: 32 },
    cameraLayout,
    batchLayout,
    [vertexLayout],
  );
  assert.equal(material.pipeline.desc.layout.desc.bindGroupLayouts[0], cameraLayout);
  assert.equal(material.pipeline.desc.layout.desc.bindGroupLayouts[1], batchLayout);
  assert.equal(material.pipeline.desc.layout.desc.bindGroupLayouts[2], material.bindGroup.desc.layout);
  assert.deepEqual(material.pipeline.desc.vertex.buffers, [vertexLayout]);
  const calls = [];
  material.bindMesh(
    { setPipeline(value) { calls.push(['pipeline', value]); }, setBindGroup(index, value) { calls.push(['group', index, value]); } },
    { id: 'camera' },
    { id: 'batch' },
  );
  assert.deepEqual(calls.map((call) => call.slice(0, 2)), [
    ['pipeline', material.pipeline], ['group', 0], ['group', 2], ['group', 1],
  ]);
});


test('mesh material can bind stable state once and update only the per-batch group', async () => {
  const { device } = fakeDevice();
  const system = new MaterialSystem(device, 'bgra8unorm');
  const material = await system.createMeshMaterial({ code, uniformSize: 32 }, {}, {}, []);
  const calls = [];
  const pass = {
    setPipeline(value) { calls.push(['pipeline', value]); },
    setBindGroup(index, value) { calls.push(['group', index, value]); },
  };
  material.bindMeshState(pass, { id: 'camera' });
  material.bindMeshBatch(pass, { id: 'batch-a' });
  material.bindMeshBatch(pass, { id: 'batch-b' });
  assert.deepEqual(calls.map((call) => call.slice(0, 2)), [
    ['pipeline', material.pipeline], ['group', 0], ['group', 2], ['group', 1], ['group', 1],
  ]);
});
