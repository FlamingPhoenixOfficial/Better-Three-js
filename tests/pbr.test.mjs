import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPbrMeshMaterial } from '../dist/pbr.js';
import { WGSL_PBR_MESH } from '../dist/shaders.js';

test('PBR factory creates a mesh material with cube environment bindings and packed parameters', async () => {
  let descriptor;
  let uniforms;
  const material = { setUniforms(data) { uniforms = data; } };
  const renderer = {
    white: { gpu: { createView() { return { id: 'white-view' }; } } },
    device: { createSampler() { return { id: 'map-sampler' }; } },
    async createMeshMaterial(value) { descriptor = value; return material; },
  };
  const environment = { id: 'cube-view' };
  const environmentSampler = { id: 'cube-sampler' };
  const result = await createPbrMeshMaterial(renderer, {
    environment,
    environmentSampler,
    baseColor: [0.8, 0.2, 0.1, 1],
    metallic: 0.7,
    roughness: 0.25,
    environmentIntensity: 1.5,
    exposure: 1.2,
  });
  assert.equal(result, material);
  assert.equal(descriptor.code, WGSL_PBR_MESH);
  assert.equal(descriptor.uniformSize, 64);
  assert.equal(descriptor.textures[0].view, environment);
  assert.equal(descriptor.textures[0].viewDimension, 'cube');
  assert.deepEqual(descriptor.textures.map((slot) => slot.binding), [1, 3, 4, 5, 6]);
  assert.deepEqual(descriptor.samplers.map((slot) => slot.binding), [2, 7]);
  assert.equal(descriptor.samplers[0].sampler, environmentSampler);
  const expected = [0.8, 0.2, 0.1, 1, 0.7, 0.25, 1.5, 1.2, 0, 0, 0, 0, 0, 0, 0, 0];
  assert.equal(uniforms.length, expected.length);
  expected.forEach((value, index) => assert.ok(Math.abs(uniforms[index] - value) < 1e-6));
});

test('PBR factory applies documented dielectric defaults', async () => {
  let uniforms;
  const renderer = {
    white: { gpu: { createView() { return { id: 'white-view' }; } } },
    device: { createSampler() { return { id: 'map-sampler' }; } },
    async createMeshMaterial() {
      return { setUniforms(data) { uniforms = data; } };
    },
  };
  await createPbrMeshMaterial(renderer, { environment: {}, environmentSampler: {} });
  assert.deepEqual(Array.from(uniforms), [1, 1, 1, 1, 0, 0.5, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('PBR factory validates physically meaningful parameter ranges', async () => {
  const renderer = {
    white: { gpu: { createView() { return {}; } } },
    device: { createSampler() { return {}; } },
    async createMeshMaterial() { return { setUniforms() {} }; },
  };
  await assert.rejects(
    createPbrMeshMaterial(renderer, { environment: {}, environmentSampler: {}, metallic: 1.2 }),
    /metallic must be between 0 and 1/,
  );
  await assert.rejects(
    createPbrMeshMaterial(renderer, { environment: {}, environmentSampler: {}, roughness: 0 }),
    /roughness must be between 0.045 and 1/,
  );
  await assert.rejects(
    createPbrMeshMaterial(renderer, { environment: {}, environmentSampler: {}, exposure: 0 }),
    /exposure must be finite and greater than zero/,
  );
});

test('PBR WGSL includes GGX, Schlick, PCF shadows, environment mip sampling and ACES tone mapping', () => {
  assert.match(WGSL_PBR_MESH, /distributionGGX/);
  assert.match(WGSL_PBR_MESH, /fresnelSchlick/);
  assert.match(WGSL_PBR_MESH, /textureSampleCompareLevel/);
  assert.match(WGSL_PBR_MESH, /textureSampleLevel\(environmentMap/);
  assert.match(WGSL_PBR_MESH, /toneMapAces/);
  assert.match(WGSL_PBR_MESH, /linearToSrgb/);
});
