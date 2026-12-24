import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  compileWGSL, ShaderCompilationError, normalizeWGSLSource,
  WGSL_NOISE, WGSL_COLOR, WGSL_FULLSCREEN_VERTEX, WGSL_FBM, WGSL_PALETTE, WGSL_SDF,
  WGSL_SHADER_EXAMPLES,
} = await import('../dist/shaders.js');

test('shader toolkit: compiles WGSL and preserves the created module', async () => {
  const module = { async getCompilationInfo() { return { messages: [] }; } };
  let descriptor;
  const device = { createShaderModule(value) { descriptor = value; return module; } };
  const result = await compileWGSL(device, '@compute @workgroup_size(1) fn main() {}', { label: 'test-compute' });
  assert.equal(result, module);
  assert.equal(descriptor.label, 'test-compute');
});

test('shader toolkit: rejects empty WGSL before calling WebGPU', async () => {
  let called = false;
  await assert.rejects(
    compileWGSL({ createShaderModule() { called = true; } }, '  '),
    /non-empty string/,
  );
  assert.equal(called, false);
});

test('shader toolkit: compilation errors include source diagnostics', async () => {
  const diagnostic = {
    message: 'unknown identifier', type: 'error',
    lineNum: 4, linePos: 8, offset: 30, length: 5,
  };
  const device = {
    createShaderModule() {
      return { async getCompilationInfo() { return { messages: [diagnostic] }; } };
    },
  };
  await assert.rejects(
    compileWGSL(device, 'invalid shader', { label: 'broken' }),
    (error) => error instanceof ShaderCompilationError &&
      error.diagnostics[0].lineNum === 4 &&
      error.diagnostics[0].linePos === 8 &&
      /broken/.test(error.message),
  );
});

test('shader toolkit: exposes reusable noise, color and fullscreen WGSL chunks', () => {
  assert.match(WGSL_NOISE, /b3ValueNoise/);
  assert.match(WGSL_NOISE, /b3Voronoi/);
  assert.match(WGSL_NOISE, /b3CellRandom/);
  assert.match(WGSL_COLOR, /b3Fresnel/);
  assert.match(WGSL_COLOR, /b3ToneMapAces/);
  assert.match(WGSL_FULLSCREEN_VERTEX, /b3FullscreenVertex/);
});

test('shader toolkit: exposes fractal, palette and SDF helper chunks', () => {
  assert.match(WGSL_FBM, /fn b3Fbm/);
  assert.match(WGSL_FBM, /fn b3Ridged/);
  assert.match(WGSL_FBM, /fn b3Warp/);
  assert.match(WGSL_PALETTE, /fn b3Palette/);
  assert.match(WGSL_PALETTE, /fn b3SrgbToLinear/);
  assert.match(WGSL_PALETTE, /fn b3LinearToSrgb/);
  assert.match(WGSL_SDF, /fn b3Rotate2D/);
  assert.match(WGSL_SDF, /fn b3SdCircle/);
  assert.match(WGSL_SDF, /fn b3SdBox/);
  assert.match(WGSL_SDF, /fn b3SdSegment/);
  assert.match(WGSL_SDF, /fn b3Smin/);
  assert.match(WGSL_SDF, /fn b3Smax/);
});

test('shader toolkit: ships runnable fragment examples for the playground', async () => {
  assert.ok(Array.isArray(WGSL_SHADER_EXAMPLES));
  assert.ok(WGSL_SHADER_EXAMPLES.length >= 12, `expected at least 12 examples, got ${WGSL_SHADER_EXAMPLES.length}`);
  const ids = new Set();
  for (const example of WGSL_SHADER_EXAMPLES) {
    assert.ok(example.id && !ids.has(example.id), `duplicate or empty example id: ${example.id}`);
    ids.add(example.id);
    assert.ok(example.name && example.description, `example ${example.id} needs a name and description`);
    assert.match(example.code, /struct Globals/);
    assert.match(example.code, /@group\(0\) @binding\(0\) var<uniform> globals: Globals/);
    assert.match(example.code, /@fragment\s+fn fs\(input: B3FullscreenOut\) -> @location\(0\) vec4f/);
  }
  for (const id of ['aurora', 'raymarch', 'voronoi', 'metaballs', 'fractal', 'fire', 'starfield', 'grid']) {
    assert.ok(ids.has(id), `missing example: ${id}`);
  }
  const device = {
    createShaderModule({ code }) {
      return { async getCompilationInfo() { return { messages: [] }; }, code };
    },
  };
  for (const example of WGSL_SHADER_EXAMPLES) {
    const source = [WGSL_FULLSCREEN_VERTEX, WGSL_COLOR, WGSL_NOISE, WGSL_FBM, WGSL_SDF, WGSL_PALETTE, example.code].join('\n');
    const module = await compileWGSL(device, source, { label: example.id });
    assert.ok(module.code.includes(example.code));
  }
});

test('shader toolkit: normalizes rich-text punctuation into WGSL-safe ASCII', () => {
  const result = normalizeWGSLSource('let text = “hello” — world…;\u00a0');
  assert.equal(result.code, 'let text = "hello" - world...; ');
  assert.equal(result.replacements, 5);
});

test('shader toolkit: fullscreen source joins stages with a real newline', async () => {
  const { createFullscreenPipeline } = await import('../dist/shaders.js');
  let source = '';
  const device = {
    createShaderModule({ code }) {
      source = code;
      return { async getCompilationInfo() { return { messages: [] }; } };
    },
    async createRenderPipelineAsync() { return {}; },
  };
  await createFullscreenPipeline(device, '@fragment fn fs(input: B3FullscreenOut) -> @location(0) vec4f { return vec4f(1.0); }', { format: 'rgba8unorm' });
  assert.ok(source.includes('}\n\n@fragment'));
  assert.ok(!source.includes('}\\n\\n@fragment'));
});
