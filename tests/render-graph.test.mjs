import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RenderGraph } from '../dist/render-graph.js';

function fakeDevice() {
  const created = [];
  const device = {
    createTexture(descriptor) {
      const texture = {
        descriptor,
        destroyed: false,
        destroy() { this.destroyed = true; },
      };
      created.push(texture);
      return texture;
    },
  };
  return { device, created };
}

const descriptor = {
  size: [64, 64, 1],
  format: 'rgba8unorm',
  usage: 0x10 | 0x04,
};

test('render graph schedules producers before consumers regardless of declaration order', () => {
  const graph = new RenderGraph();
  const color = graph.createTexture(descriptor);
  const output = graph.createTexture(descriptor);
  const calls = [];
  graph.addPass({ name: 'composite', reads: [color], writes: [output], execute: () => calls.push('composite') });
  graph.addPass({ name: 'scene', writes: [color], execute: () => calls.push('scene') });
  const { device } = fakeDevice();
  const compiled = graph.compile(device);
  assert.deepEqual(compiled.passNames, ['scene', 'composite']);
  compiled.encode({});
  assert.deepEqual(calls, ['scene', 'composite']);
});

test('render graph aliases compatible transient textures with disjoint lifetimes', () => {
  const graph = new RenderGraph();
  const a = graph.createTexture({ ...descriptor, label: 'a' });
  const b = graph.createTexture({ ...descriptor, label: 'b' });
  graph.addPass({ name: 'write-a', writes: [a], execute: () => {} });
  graph.addPass({ name: 'read-a', reads: [a], execute: () => {} });
  graph.addPass({ name: 'write-b', writes: [b], execute: () => {} });
  const { device, created } = fakeDevice();
  const compiled = graph.compile(device);
  assert.equal(compiled.transientTextureCount, 1);
  assert.equal(created.length, 1);
  assert.equal(compiled.texture(a), compiled.texture(b));
  compiled.destroy();
  assert.equal(created[0].destroyed, true);
});

test('render graph keeps imported textures caller-owned', () => {
  const graph = new RenderGraph();
  const imported = { destroyed: false, destroy() { this.destroyed = true; } };
  const handle = graph.importTexture(imported, 'swapchain');
  graph.addPass({ name: 'present', reads: [handle], execute: () => {} });
  const { device, created } = fakeDevice();
  const compiled = graph.compile(device);
  assert.equal(compiled.texture(handle), imported);
  assert.equal(created.length, 0);
  compiled.destroy();
  assert.equal(imported.destroyed, false);
});

test('render graph rejects transient read-before-write and multiple writers', () => {
  const graph = new RenderGraph();
  const texture = graph.createTexture(descriptor);
  graph.addPass({ name: 'reader', reads: [texture], execute: () => {} });
  const { device } = fakeDevice();
  assert.throws(() => graph.compile(device), /never written/);

  const other = new RenderGraph();
  const target = other.createTexture(descriptor);
  other.addPass({ name: 'writer-a', writes: [target], execute: () => {} });
  other.addPass({ name: 'writer-b', writes: [target], execute: () => {} });
  assert.throws(() => other.compile(device), /multiple writers/);
});

test('render graph detects explicit dependency cycles', () => {
  const graph = new RenderGraph();
  graph.addPass({ name: 'a', after: ['b'], execute: () => {} });
  graph.addPass({ name: 'b', after: ['a'], execute: () => {} });
  const { device } = fakeDevice();
  assert.throws(() => graph.compile(device), /dependency cycle/);
});

test('compiled render graph cannot encode after destruction', () => {
  const graph = new RenderGraph();
  const texture = graph.createTexture(descriptor);
  graph.addPass({ name: 'write', writes: [texture], execute: () => {} });
  const { device } = fakeDevice();
  const compiled = graph.compile(device);
  compiled.destroy();
  assert.throws(() => compiled.encode({}), /disposed/);
});
