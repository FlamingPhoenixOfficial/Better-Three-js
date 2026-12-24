import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnvironmentMap,
  WGSL_EQUIRECT_TO_CUBE,
  WGSL_ENVIRONMENT_PREFILTER,
} from '../dist/environment.js';

test('environment map options validate cube dimensions and quality settings before GPU allocation', async () => {
  const device = {};
  const source = {};
  const sampler = {};
  await assert.rejects(
    createEnvironmentMap(device, source, sampler, { size: 96 }),
    /power of two/,
  );
  await assert.rejects(
    createEnvironmentMap(device, source, sampler, { size: 64, mipLevelCount: 8 }),
    /mipLevelCount/,
  );
  await assert.rejects(
    createEnvironmentMap(device, source, sampler, { size: 64, sampleCount: 8 }),
    /sampleCount/,
  );
});

test('environment map shaders implement lat-long cube conversion and GGX prefiltering', () => {
  assert.match(WGSL_EQUIRECT_TO_CUBE, /faceDirection/);
  assert.match(WGSL_EQUIRECT_TO_CUBE, /atan2/);
  assert.match(WGSL_EQUIRECT_TO_CUBE, /textureStore/);
  assert.match(WGSL_ENVIRONMENT_PREFILTER, /textureSampleLevel\\(sourceCube/);
  assert.match(WGSL_ENVIRONMENT_PREFILTER, /radicalInverse/);
  assert.match(WGSL_ENVIRONMENT_PREFILTER, /textureSampleLevel\\(sourceCube/);
});
