/**
 * Small public WGSL toolkit for applications that want to author their own
 * WebGPU shaders without taking a dependency on the renderer internals.
 */

/** Replace common rich-text punctuation with WGSL-safe ASCII equivalents. */
export function normalizeWGSLSource(source: string): { code: string; replacements: number } {
  const substitutions: [RegExp, string][] = [
    [/\uFEFF/g, ''],
    [/\u00A0/g, ' '],
    [/[\u2018\u2019\u201A\u201B]/g, "'"],
    [/[\u201C\u201D\u201E\u201F]/g, '"'],
    [/[\u2010-\u2015\u2212]/g, '-'],
    [/\u2026/g, '...'],
    [/\u2192/g, '->'],
  ];
  let code = source;
  let replacements = 0;
  for (const [pattern, replacement] of substitutions) {
    code = code.replace(pattern, () => { replacements++; return replacement; });
  }
  return { code, replacements };
}

export interface ShaderCompileOptions {
  /** Optional label shown in WebGPU validation/debug messages. */
  label?: string;
}

export interface ShaderDiagnostic {
  message: string;
  type: 'error' | 'warning' | 'info';
  lineNum: number;
  linePos: number;
  offset: number;
  length: number;
}

export class ShaderCompilationError extends Error {
  readonly diagnostics: readonly ShaderDiagnostic[];

  constructor(label: string, diagnostics: readonly ShaderDiagnostic[]) {
    super(`WGSL shader "${label}" failed to compile: ${diagnostics.map((d) => d.message).join('; ')}`);
    this.name = 'ShaderCompilationError';
    this.diagnostics = diagnostics;
  }
}

/**
 * Create a shader module and wait for its compiler diagnostics. WebGPU shader
 * modules are asynchronous; this helper makes errors available before a
 * pipeline is created and preserves line/column information for editor UIs.
 */
export async function compileWGSL(
  device: GPUDevice,
  code: string,
  options: ShaderCompileOptions = {},
): Promise<GPUShaderModule> {
  if (typeof code !== 'string' || code.trim().length === 0) {
    throw new TypeError('WGSL source must be a non-empty string.');
  }
  const label = options.label ?? 'custom-wgsl';
  const normalized = normalizeWGSLSource(code);
  const module = device.createShaderModule({ code: normalized.code, label });
  const info = await module.getCompilationInfo();
  const diagnostics: ShaderDiagnostic[] = info.messages.map((message) => ({
    message: message.message,
    type: message.type,
    lineNum: message.lineNum,
    linePos: message.linePos,
    offset: message.offset,
    length: message.length,
  }));
  const errors = diagnostics.filter((d) => d.type === 'error');
  if (errors.length) throw new ShaderCompilationError(label, errors);
  return module;
}


export interface FullscreenPipelineOptions extends ShaderCompileOptions {
  /** Output format must match the target texture or canvas configuration. */
  format: GPUTextureFormat;
  fragmentEntryPoint?: string;
  vertexEntryPoint?: string;
}

/**
 * Compile a fragment shader and create a render pipeline using the toolkit's
 * full-screen triangle vertex stage. The pipeline uses auto layout.
 */
export async function createFullscreenPipeline(
  device: GPUDevice,
  fragmentCode: string,
  options: FullscreenPipelineOptions,
): Promise<GPURenderPipeline> {
  if (!options || typeof options.format !== 'string' || options.format.length === 0) {
    throw new TypeError('A valid GPUTextureFormat is required.');
  }
  const label = options.label ?? 'b3-fullscreen-pipeline';
  // Keep the shared vertex output struct and both entry points in one module.
  const module = await compileWGSL(device, `${WGSL_FULLSCREEN_VERTEX}\n${fragmentCode}`, { label });
  return device.createRenderPipelineAsync({
    label,
    layout: 'auto',
    vertex: { module, entryPoint: options.vertexEntryPoint ?? 'b3FullscreenVertex' },
    fragment: {
      module,
      entryPoint: options.fragmentEntryPoint ?? 'fs',
      targets: [{ format: options.format }],
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
  });
}

/** Common deterministic hash/noise functions for WGSL shader composition. */
export const WGSL_NOISE = /* wgsl */ `
fn b3Hash(x: u32) -> u32 {
  var v = x * 747796405u + 2891336453u;
  v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (v >> 22u) ^ v;
}

fn b3Random(x: u32) -> f32 {
  return f32(b3Hash(x)) * 2.3283064365386963e-10;
}

fn b3Hash2(p: vec2f) -> f32 {
  let q = vec2u(bitcast<u32>(p.x), bitcast<u32>(p.y));
  return b3Random(q.x ^ (q.y * 0x9e3779b9u));
}

fn b3ValueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = b3Hash2(i);
  let b = b3Hash2(i + vec2f(1.0, 0.0));
  let c = b3Hash2(i + vec2f(0.0, 1.0));
  let d = b3Hash2(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

/** Color-space and procedural shading helpers. */
export const WGSL_COLOR = /* wgsl */ `
fn b3Saturate(x: f32) -> f32 {
  return clamp(x, 0.0, 1.0);
}

fn b3Luminance(color: vec3f) -> f32 {
  return dot(color, vec3f(0.2126, 0.7152, 0.0722));
}

fn b3RgbToHsv(c: vec3f) -> vec3f {
  let k = vec4f(0.0, -0.3333333, 0.6666667, -1.0);
  let p = mix(vec4f(c.bg, k.wz), vec4f(c.gb, k.xy), step(c.b, c.g));
  let q = mix(vec4f(p.xyw, c.r), vec4f(c.r, p.yzx), step(p.x, c.r));
  let d = q.x - min(q.w, q.y);
  let e = 1.0e-10;
  return vec3f(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

fn b3HsvToRgb(c: vec3f) -> vec3f {
  let p = abs(fract(c.xxx + vec3f(0.0, 0.6666667, 0.3333333)) * 6.0 - 3.0);
  return c.z * mix(vec3f(1.0), clamp(p - 1.0, vec3f(0.0), vec3f(1.0)), c.y);
}

fn b3Fresnel(normal: vec3f, viewDir: vec3f, power: f32) -> f32 {
  return pow(1.0 - b3Saturate(dot(normalize(normal), normalize(viewDir))), max(power, 0.0001));
}

fn b3ToneMapAces(color: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((color * (a * color + b)) / (color * (c * color + d) + e), vec3f(0.0), vec3f(1.0));
}
`;

/** A compact reusable full-screen triangle vertex stage. */
export const WGSL_FULLSCREEN_VERTEX = /* wgsl */ `
struct B3FullscreenOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn b3FullscreenVertex(@builtin(vertex_index) index: u32) -> B3FullscreenOut {
  let positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  let p = positions[index];
  var out: B3FullscreenOut;
  out.position = vec4f(p, 0.0, 1.0);
  out.uv = p * vec2f(0.5, -0.5) + vec2f(0.5);
  return out;
}
`;


/** A complete example WGSL shader for Renderer.createMeshMaterial(). */
export const WGSL_MESH_MATERIAL = /* wgsl */ `
struct Camera {
  viewProj: mat4x4f,
  lightViewProj: mat4x4f,
  frustum: array<vec4f, 6>,
  eye: vec4f,
  lightDir: vec4f,
  lightColor: vec4f,
  ambient: vec4f,
  misc: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camForward: vec4f,
};
struct Instance {
  r0: vec4f,
  r1: vec4f,
  r2: vec4f,
  color: vec4f,
};
@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
@group(1) @binding(0) var<storage, read> visible: array<u32>;
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var tex: texture_2d<f32>;
@group(1) @binding(3) var samp: sampler;
struct MaterialParams { tint: vec4f };
@group(2) @binding(0) var<uniform> material: MaterialParams;
struct MeshOut {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
  @location(1) uv: vec2f,
  @location(2) color: vec4f,
  @location(3) worldPos: vec3f,
};
@vertex
fn vs(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @builtin(instance_index) instanceIndex: u32,
) -> MeshOut {
  let inst = instances[visible[instanceIndex]];
  let local = vec4f(position, 1.0);
  let world = vec4f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local), 1.0);
  var out: MeshOut;
  out.position = cam.viewProj * world;
  out.normal = normalize(vec3f(dot(inst.r0.xyz, normal), dot(inst.r1.xyz, normal), dot(inst.r2.xyz, normal)));
  out.uv = uv;
  out.color = inst.color;
  out.worldPos = world.xyz;
  return out;
}
@fragment
fn fs(input: MeshOut) -> @location(0) vec4f {
  return input.color * textureSample(tex, samp, input.uv) * material.tint;
}
`;
