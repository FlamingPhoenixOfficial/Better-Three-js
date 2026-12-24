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

/** Two random numbers for an integer cell, from its floor coordinates and a salt. */
fn b3CellRandom(cell: vec2f, salt: u32) -> vec2f {
  let id = vec2u(bitcast<u32>(i32(cell.x)), bitcast<u32>(i32(cell.y)));
  let h1 = b3Hash(id.x ^ (id.y * 0x9e3779b9u) ^ salt);
  let h2 = b3Hash(h1 ^ 0x85ebca6bu);
  return vec2f(b3Random(h1), b3Random(h2));
}

/** Voronoi cell query: returns (distance to the nearest feature point, distance to the second nearest). */
fn b3Voronoi(p: vec2f) -> vec2f {
  let cell = floor(p);
  let local = p - cell;
  var f1 = 8.0;
  var f2 = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let offset = vec2f(f32(x), f32(y));
      let jitter = b3CellRandom(cell + offset, 0u);
      let feature = offset + jitter - local;
      let d = dot(feature, feature);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
    }
  }
  return vec2f(sqrt(f1), sqrt(f2));
}
`;

/** Fractal noise built on b3ValueNoise. Use with WGSL_NOISE. */
export const WGSL_FBM = /* wgsl */ `
/** Five octaves of smooth value noise. Range about 0 to 1. */
fn b3Fbm(p: vec2f) -> f32 {
  var q = p;
  var value = 0.0;
  var amp = 0.5;
  for (var i = 0; i < 5; i++) {
    value += amp * b3ValueNoise(q);
    q = q * 2.03 + vec2f(17.3, 9.1);
    amp *= 0.5;
  }
  return value;
}

/** Five octaves of ridged noise: bright thin ridges, good for fire and veins. */
fn b3Ridged(p: vec2f) -> f32 {
  var q = p;
  var value = 0.0;
  var amp = 0.5;
  for (var i = 0; i < 5; i++) {
    let n = 1.0 - abs(b3ValueNoise(q) * 2.0 - 1.0);
    value += amp * n * n;
    q = q * 2.05 + vec2f(11.7, 5.3);
    amp *= 0.5;
  }
  return value;
}

/** Domain-warp offset: two slow noise fields that make other patterns flow. */
fn b3Warp(p: vec2f, time: f32) -> vec2f {
  let tx = b3Fbm(p + vec2f(0.0, time * 0.15));
  let ty = b3Fbm(p + vec2f(5.2, 1.3 - time * 0.12));
  return vec2f(tx, ty);
}
`;

/** Cosine palette and linear/sRGB conversion helpers. */
export const WGSL_PALETTE = /* wgsl */ `
/** Inigo Quilez style cosine palette. Try a = 0.5, b = 0.5, c = 1.0, d = (0, 0.33, 0.67). */
fn b3Palette(t: f32, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec3f {
  return a + b * cos(6.28318530718 * (c * t + d));
}

fn b3SrgbToLinear(color: vec3f) -> vec3f {
  let low = color / 12.92;
  let high = pow((color + vec3f(0.055)) / 1.055, vec3f(2.4));
  return select(high, low, color <= vec3f(0.04045));
}

fn b3LinearToSrgb(color: vec3f) -> vec3f {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - vec3f(0.055);
  return select(high, low, color <= vec3f(0.0031308));
}
`;

/** 2D signed distance fields: shapes, smooth blends and 2D rotation. */
export const WGSL_SDF = /* wgsl */ `
fn b3Rotate2D(p: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

fn b3SdCircle(p: vec2f, radius: f32) -> f32 {
  return length(p) - radius;
}

fn b3SdBox(p: vec2f, halfSize: vec2f) -> f32 {
  let q = abs(p) - halfSize;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
}

fn b3SdSegment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

/** Smooth minimum (smooth union) of two distances. Smaller k gives a sharper join. */
fn b3Smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.0001), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

/** Smooth maximum (smooth intersection) of two distances. */
fn b3Smax(a: f32, b: f32, k: f32) -> f32 {
  return -b3Smin(-a, -b, k);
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


/** Example fragment shaders that share the Globals uniform and the toolkit chunks. */
export interface ShaderExample {
  readonly id: string;
  readonly name: string;
  /** One line shown under the preset picker. */
  readonly description: string;
  /** Fragment WGSL. The playground adds WGSL_FULLSCREEN_VERTEX and the helper chunks. */
  readonly code: string;
}

const GLOBALS = `struct Globals {
  time: f32,
  resolution: vec2f,
  mouse: vec2f,
}
@group(0) @binding(0) var<uniform> globals: Globals;
`;

const example = (id: string, name: string, description: string, body: string): ShaderExample => ({
  id, name, description, code: `${GLOBALS}\n${body}`,
});

/**
 * Ready-to-run fragment shaders for the live playground and for learning the
 * toolkit helpers. Bind `globals` as a 32-byte uniform: time at float 0,
 * resolution at floats 2 and 3, pointer at floats 4 and 5.
 */
function defineExamples(): readonly ShaderExample[] {
  return [
  example('aurora', 'Aurora', 'Layered glowing ribbons with a slow color drift.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv;
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let drift = globals.time * 0.18 + (globals.mouse.x - 0.5) * 0.9;
  let wave = sin(p.x * 7.0 + drift + sin(p.y * 5.0 - drift) * 1.4);
  let band = exp(-abs(p.y - wave * 0.12 - 0.12) * 13.0);
  let glow = exp(-abs(p.y + wave * 0.08 + 0.18) * 8.0);
  let hue = 0.48 + 0.16 * sin(globals.time * 0.12 + p.x * 1.8);
  let color = b3HsvToRgb(vec3f(hue, 0.72, 0.18 + band * 0.9 + glow * 0.45));
  return vec4f(color, 1.0);
}`),
  example('plasma', 'Plasma', 'Classic sine interference pattern with a moving hue.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv;
  let t = globals.time * 0.7;
  let v = sin(uv.x * 10.0 + t) + sin(uv.y * 12.0 - t);
  let v2 = sin((uv.x + uv.y) * 8.0 + t * 1.3);
  let hue = fract((v + v2 + 3.0) * 0.13);
  let color = b3HsvToRgb(vec3f(hue, 0.82, 0.25 + 0.75 * abs(sin(v * 0.8))));
  return vec4f(color, 1.0);
}`),
  example('noise', 'Noise field', 'Ridged value noise with pointer drift.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv * 5.0 + (globals.mouse - vec2f(0.5)) * 1.2;
  let n = b3ValueNoise(uv + vec2f(globals.time * 0.12, globals.time * 0.08));
  let ridge = 1.0 - abs(n * 2.0 - 1.0);
  let color = mix(vec3f(0.015, 0.04, 0.11), vec3f(18.0 / 100.0, 0.82, 0.92), ridge);
  return vec4f(color, 1.0);
}`),
  example('fbm', 'Fractal clouds', 'Domain-warped fBM clouds with palette coloring.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0) * 3.0;
  let t = globals.time * 0.15;
  let q = p + (globals.mouse - vec2f(0.5)) * 1.5;
  let w = b3Warp(q * 0.8, globals.time * 0.25);
  let n = b3Fbm(q + w * 2.4 + vec2f(t, -t * 0.6));
  let ridge = b3Ridged(q * 1.1 - vec2f(t * 0.5, 0.0));
  let clouds = clamp(n * 1.15 + ridge * 0.3 - 0.2, 0.0, 1.0);
  let color = b3Palette(clouds + 0.08 * sin(globals.time * 0.2), vec3f(0.16, 0.2, 0.36), vec3f(0.45, 0.4, 0.5), vec3f(1.0), vec3f(0.0, 0.15, 0.3));
  let sky = mix(vec3f(0.02, 0.025, 0.06), vec3f(0.07, 0.1, 0.2), input.uv.y);
  return vec4f(b3ToneMapAces(sky + color * clouds * 0.95), 1.0);
}`),
  example('voronoi', 'Voronoi cells', 'Warped cells with glowing edges.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let drift = globals.time * 0.12 + (globals.mouse.x - 0.5) * 0.8;
  let q = b3Rotate2D(p, drift) * 4.0;
  let warped = q + (b3Warp(q * 0.6, globals.time * 0.4) - vec2f(0.5)) * 0.9;
  let cells = b3Voronoi(warped);
  let edge = smoothstep(0.0, 0.12, cells.y - cells.x);
  let hue = 0.5 + 0.5 * sin(cells.x * 6.0 + globals.time * 0.5 + p.x * 2.0);
  let base = b3Palette(hue, vec3f(0.12, 0.18, 0.32), vec3f(0.28, 0.25, 0.5), vec3f(1.0), vec3f(0.0, 0.15, 0.3));
  let glow = vec3f(1.0, 0.65, 0.25) * pow(1.0 - edge, 2.0) * 0.75;
  return vec4f(b3ToneMapAces(base * (0.25 + 0.75 * edge) + glow), 1.0);
}`),
  example('metaballs', 'Metaballs', 'Smooth union of moving circles that follows the pointer.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0) * 2.0;
  let t = globals.time;
  let attract = (globals.mouse - vec2f(0.5)) * vec2f(aspect, -1.0) * 2.0;
  let a = p - vec2f(cos(t * 0.9) * 0.55, sin(t * 1.1) * 0.35);
  let b = p - vec2f(cos(t * 0.7 + 2.1) * 0.5, sin(t * 0.8 + 1.3) * 0.4);
  let c = p - vec2f(cos(t * 1.3 + 4.2) * 0.45, sin(t * 1.0 + 3.1) * 0.45);
  let d = p - attract * 0.5;
  var dist = b3SdCircle(a, 0.28);
  dist = b3Smin(dist, b3SdCircle(b, 0.22), 0.35);
  dist = b3Smin(dist, b3SdCircle(c, 0.18), 0.35);
  dist = b3Smin(dist, b3SdCircle(d, 0.14), 0.3);
  let inside = smoothstep(0.012, -0.012, dist);
  let rim = smoothstep(0.12, 0.0, abs(dist));
  let hue = 0.55 + 0.3 * atan2(p.y, p.x) / 6.2831853 + 0.05 * sin(t * 0.5);
  let blob = b3Palette(hue, vec3f(0.35, 0.3, 0.45), vec3f(0.4, 0.35, 0.4), vec3f(1.0), vec3f(0.0, 0.1, 0.2));
  let bg = vec3f(0.02, 0.025, 0.05);
  let color = mix(bg, blob * (0.7 + 0.5 * rim), inside) + vec3f(0.4, 0.75, 1.0) * rim * 0.45;
  return vec4f(b3ToneMapAces(color), 1.0);
}`),
  example('raymarch', 'Raymarched orbs', 'A tiny 3D raymarcher: two lit spheres, rim light and a moving light.', `fn scene(p: vec3f) -> f32 {
  let a = length(p - vec3f(-0.75, 0.1, 0.0)) - 0.55;
  let orbit = vec3f(cos(globals.time * 0.7), 0.3 + 0.25 * sin(globals.time * 1.1), sin(globals.time * 0.7));
  let b = length(p - orbit) - 0.32;
  return min(a, b);
}
fn sceneNormal(p: vec3f) -> vec3f {
  let e = vec2f(0.002, 0.0);
  return normalize(vec3f(
    scene(p + e.xyy) - scene(p - e.xyy),
    scene(p + e.yxy) - scene(p - e.yxy),
    scene(p + e.yyx) - scene(p - e.yyx),
  ));
}
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let uv = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let ro = vec3f(sin(globals.time * 0.25) * 0.5, 0.8 + (globals.mouse.y - 0.5) * 0.8, 3.3);
  let ta = vec3f(0.0, 0.15, 0.0);
  let fw = normalize(ta - ro);
  let rt = normalize(cross(fw, vec3f(0.0, 1.0, 0.0)));
  let up = cross(rt, fw);
  let rd = normalize(uv.x * rt + uv.y * up + fw * 1.7);
  var t = 0.0;
  var hit = false;
  for (var i = 0; i < 72; i++) {
    let d = scene(ro + rd * t);
    if (d < 0.002) { hit = true; break; }
    t += d;
    if (t > 14.0) { break; }
  }
  var color = mix(vec3f(0.02, 0.03, 0.09), vec3f(0.16, 0.07, 0.28), input.uv.y);
  if (hit) {
    let p = ro + rd * t;
    let n = sceneNormal(p);
    let l = normalize(vec3f(0.6, 0.8, 0.4));
    let diff = max(dot(n, l), 0.0);
    let rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    let base = b3Palette(t * 0.25 + globals.time * 0.05, vec3f(0.45), vec3f(0.45), vec3f(1.0), vec3f(0.0, 0.33, 0.67));
    let spec = pow(max(dot(reflect(-l, n), -rd), 0.0), 32.0);
    color = base * (0.35 + diff * 0.9) + rim * vec3f(0.35, 0.8, 1.0) * 0.7 + spec * vec3f(1.0, 0.9, 0.7) * 0.6;
  }
  return vec4f(b3ToneMapAces(color), 1.0);
}`),
  example('fractal', 'Mandelbrot zoom', 'Escape-time fractal with palette shading. Move the pointer to pan.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  var c = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0) * 2.2;
  c += vec2f(-0.6, 0.0) + (globals.mouse - vec2f(0.5)) * vec2f(1.2, -1.2);
  let zoom = 0.75 + 0.4 * (0.5 + 0.5 * sin(globals.time * 0.25));
  var z = vec2f(0.0);
  var escaped = false;
  var steps = 0.0;
  for (var n = 0; n < 80; n++) {
    z = vec2f(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c * zoom;
    if (dot(z, z) > 16.0) { escaped = true; steps = f32(n); break; }
  }
  var color = vec3f(0.01, 0.015, 0.03);
  if (escaped) {
    let t = steps / 80.0;
    let glow = b3Palette(t * 2.4 + globals.time * 0.08, vec3f(0.25), vec3f(0.45), vec3f(1.0), vec3f(0.0, 0.2, 0.45));
    color = b3ToneMapAces(glow * (0.5 + 0.5 * sin(t * 28.0)));
  }
  return vec4f(color, 1.0);
}`),
  example('tunnel', 'Warp tunnel', 'Polar tunnel with moving rings and spinning spokes.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let r = max(length(p), 0.0001);
  let a = atan2(p.y, p.x);
  let depth = 0.28 / r + globals.time * 0.9;
  let twist = a * 3.0 + depth * 0.6 + (globals.mouse.x - 0.5) * 2.5;
  let ring = 0.5 + 0.5 * sin(depth * 5.0);
  let spoke = 0.5 + 0.5 * sin(twist * 4.0 + depth * 1.5);
  let hue = fract(depth * 0.12 + a * 0.15 + (globals.mouse.y - 0.5) * 0.4);
  let color = b3Palette(hue, vec3f(0.22, 0.18, 0.35), vec3f(0.35, 0.3, 0.45), vec3f(1.0, 0.8, 0.6), vec3f(0.0, 0.15, 0.3));
  let glow = pow(max(1.0 - r * 1.6, 0.0), 2.5);
  return vec4f(b3ToneMapAces(color * (0.15 + ring * spoke * 1.6) + vec3f(0.4, 0.7, 1.0) * glow * 0.6), 1.0);
}`),
  example('fire', 'Lava flow', 'Ridged and warped fBM with a hot palette.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let speed = globals.time * 0.35;
  let q = p * 3.2 + vec2f((globals.mouse.x - 0.5) * 1.2, speed);
  let w = b3Warp(q * 0.7, globals.time * 0.5);
  let n = b3Fbm(q + w * 2.2);
  let ridge = b3Ridged(q * 1.4 - vec2f(0.0, speed * 1.3));
  let heat = clamp(n * 0.9 + ridge * 0.55 - 0.25, 0.0, 1.0);
  var color = b3Palette(heat, vec3f(0.05, 0.0, 0.02), vec3f(0.9, 0.35, 0.08), vec3f(0.7, 0.45, 0.2), vec3f(0.0, 0.05, 0.12));
  color += vec3f(1.0, 0.75, 0.3) * pow(heat, 4.0) * 0.8;
  return vec4f(b3ToneMapAces(color * 1.25), 1.0);
}`),
  example('kaleidoscope', 'Kaleidoscope', 'Mirrored polar folds with flowing palette color.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let r = length(p);
  let angle = atan2(p.y, p.x) + globals.time * 0.15;
  let folded = abs(fract(angle / 6.2831853 * 6.0) - 0.5) * 2.0;
  let q = vec2f(folded, r * 3.0 - globals.time * 0.4);
  let n = b3Fbm(q * 1.7 + vec2f((globals.mouse.x - 0.5) * 2.0, globals.mouse.y));
  let ring = 0.5 + 0.5 * sin(r * 22.0 - globals.time * 1.8 + n * 6.0);
  let hue = fract(r * 0.9 - globals.time * 0.08 + n * 0.5);
  var color = b3Palette(hue, vec3f(0.32, 0.25, 0.4), vec3f(0.42, 0.35, 0.45), vec3f(1.0), vec3f(0.0, 0.2, 0.4));
  color *= 0.35 + 0.85 * ring * (0.6 + n * 0.6);
  let vignette = smoothstep(1.15, 0.25, r);
  return vec4f(b3ToneMapAces(color * vignette), 1.0);
}`),
  example('starfield', 'Starfield', 'Four parallax star layers with twinkle and a faint nebula band.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let drift = (globals.mouse - vec2f(0.5)) * vec2f(aspect, -1.0);
  var color = vec3f(0.01, 0.015, 0.04);
  for (var layer = 0; layer < 4; layer++) {
    let fi = f32(layer);
    let scale = 5.0 + fi * 4.0;
    let q = p * scale + drift * (1.0 + fi * 0.6);
    let cell = floor(q);
    let local = fract(q) - vec2f(0.5);
    let rnd = b3CellRandom(cell, u32(layer) * 977u);
    let center = (rnd - vec2f(0.5)) * 0.7;
    let dist = length(local - center);
    let twinkle = 0.55 + 0.45 * sin(globals.time * (1.0 + rnd.x * 2.5) * (0.75 + fi * 1.05) + rnd.y * 6.283);
    let star = smoothstep(0.09 / (1.0 + fi * 0.4), 0.0, dist) * twinkle;
    let tint = b3HsvToRgb(vec3f(rnd.x * 0.25 + 0.5, 0.5, 1.0));
    color += tint * star * (1.2 - fi * 0.22);
  }
  let band = b3Ridged(p * 1.6 + vec2f(globals.time * 0.05, 0.0)) * 0.35;
  color += vec3f(0.15, 0.1, 0.35) * band * 0.35;
  return vec4f(b3ToneMapAces(color), 1.0);
}`),
  example('grid', 'Synthwave grid', 'A retro horizon: striped sun above, glowing perspective grid below.', `@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (input.uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let horizon = 0.05;
  var color = vec3f(0.0);
  if (p.y < horizon) {
    let t = (p.y - horizon) / max(0.5 - horizon, 0.0001);
    color = mix(vec3f(0.25, 0.08, 0.35), vec3f(0.01, 0.01, 0.06), clamp(1.0 + t * 0.9, 0.0, 1.0));
    let sunCenter = vec2f((globals.mouse.x - 0.5) * 0.6, horizon + 0.12);
    let sun = smoothstep(0.17, 0.16, length(p - sunCenter));
    let stripes = step(0.5, fract((p.y - horizon) * 26.0 - globals.time * 0.5));
    let sunColor = mix(vec3f(1.0, 0.85, 0.25), vec3f(1.0, 0.15, 0.45), clamp((horizon + 0.3 - p.y) * 3.5, 0.0, 1.0));
    color = mix(color, sunColor * (0.35 + 0.65 * stripes), sun);
  } else {
    let depth = 0.32 / max(p.y - horizon, 0.0001);
    let gx = p.x * depth;
    let gz = depth + globals.time * 2.4;
    let fade = clamp((p.y - horizon) * 6.0, 0.0, 1.0);
    let base = mix(vec3f(0.07, 0.02, 0.16), vec3f(0.02, 0.01, 0.07), fade);
    let line = max(smoothstep(0.46, 0.5, abs(fract(gx) - 0.5)), smoothstep(0.46, 0.5, abs(fract(gz) - 0.5)));
    let glow = vec3f(1.0, 0.2, 0.65) * line * (0.5 + 0.5 * sin(gz * 0.5 + globals.time));
    color = base + glow * (1.0 - fade * 0.65);
  }
  return vec4f(b3ToneMapAces(color), 1.0);
}`),
  ];
}

/** Ready-to-run fragment examples. Marked pure so bundlers drop them when unused. */
export const WGSL_SHADER_EXAMPLES: readonly ShaderExample[] = /*#__PURE__*/ defineExamples();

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


/** Metallic/roughness PBR mesh shader. Environment input must be a prefiltered cube map with mip levels. */
export const WGSL_PBR_MESH = /* wgsl */ `
const PI: f32 = 3.14159265359;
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
  r0: vec4f, r1: vec4f, r2: vec4f, color: vec4f,
};
@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
@group(1) @binding(0) var<storage, read> visible: array<u32>;
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var baseColorMap: texture_2d<f32>;
@group(1) @binding(3) var baseColorSampler: sampler;
struct PbrParams {
  baseColor: vec4f,
  metallic: f32,
  roughness: f32,
  environmentIntensity: f32,
  exposure: f32,
  mapFlags: vec4f,
  emissiveFactor: vec4f,
};
@group(2) @binding(0) var<uniform> pbr: PbrParams;
@group(2) @binding(1) var environmentMap: texture_cube<f32>;
@group(2) @binding(2) var environmentSampler: sampler;
@group(2) @binding(3) var metallicRoughnessMap: texture_2d<f32>;
@group(2) @binding(4) var normalMap: texture_2d<f32>;
@group(2) @binding(5) var occlusionMap: texture_2d<f32>;
@group(2) @binding(6) var emissiveMap: texture_2d<f32>;
@group(2) @binding(7) var materialMapSampler: sampler;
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
fn distributionGGX(nDotH: f32, roughness: f32) -> f32 {
  let a = max(roughness * roughness, 0.0025);
  let a2 = a * a;
  let d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 0.000001);
}
fn geometrySchlickGGX(nDotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 0.000001);
}
fn fresnelSchlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
}
fn pbrShadow(worldPos: vec3f, nDotL: f32) -> f32 {
  if (cam.misc.x < 0.5) { return 1.0; }
  let lightPos = cam.lightViewProj * vec4f(worldPos, 1.0);
  if (lightPos.w <= 0.0) { return 1.0; }
  let ndc = lightPos.xyz / lightPos.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, -ndc.y * 0.5 + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) { return 1.0; }
  let bias = 0.0008 + 0.002 * (1.0 - nDotL);
  let texel = 1.0 / 2048.0;
  var visibility = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      visibility += textureSampleCompareLevel(shadowMap, shadowSamp, uv + vec2f(f32(x), f32(y)) * texel, ndc.z - bias);
    }
  }
  return visibility / 9.0;
}
fn toneMapAces(color: vec3f) -> vec3f {
  return clamp((color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
fn linearToSrgb(color: vec3f) -> vec3f {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, color <= vec3f(0.0031308));
}
@fragment
fn fs(input: MeshOut) -> @location(0) vec4f {
  let texel = textureSample(baseColorMap, baseColorSampler, input.uv);
  let base = max(pbr.baseColor.rgb * input.color.rgb * texel.rgb, vec3f(0.0));
  let alpha = pbr.baseColor.a * input.color.a * texel.a;
  let mrSample = textureSample(metallicRoughnessMap, materialMapSampler, input.uv);
  let metallic = clamp(pbr.metallic * select(1.0, mrSample.b, pbr.mapFlags.x > 0.5), 0.0, 1.0);
  let roughness = clamp(pbr.roughness * select(1.0, mrSample.g, pbr.mapFlags.x > 0.5), 0.045, 1.0);
  var n = normalize(input.normal);
  if (pbr.mapFlags.y > 0.5) {
    let tangentDeriv = dpdx(input.worldPos) * dpdy(input.uv).y - dpdy(input.worldPos) * dpdx(input.uv).y;
    let bitangentDeriv = -dpdx(input.worldPos) * dpdy(input.uv).x + dpdy(input.worldPos) * dpdx(input.uv).x;
    let tangent = normalize(tangentDeriv);
    let bitangent = normalize(bitangentDeriv);
    let tangentNormal = textureSample(normalMap, materialMapSampler, input.uv).xyz * 2.0 - vec3f(1.0);
    n = normalize(mat3x3f(tangent, bitangent, n) * tangentNormal);
  }
  let v = normalize(cam.eye.xyz - input.worldPos);
  let l = normalize(cam.lightDir.xyz);
  let h = normalize(v + l);
  let nDotV = max(dot(n, v), 0.001);
  let nDotL = max(dot(n, l), 0.0);
  let nDotH = max(dot(n, h), 0.0);
  let vDotH = max(dot(v, h), 0.0);
  let f0 = mix(vec3f(0.04), base, metallic);
  let f = fresnelSchlick(vDotH, f0);
  let d = distributionGGX(nDotH, roughness);
  let g = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
  let specular = (d * g * f) / max(4.0 * nDotV * max(nDotL, 0.001), 0.001);
  let diffuseWeight = (vec3f(1.0) - f) * (1.0 - metallic);
  let diffuse = diffuseWeight * base / PI;
  let shadow = pbrShadow(input.worldPos, nDotL);
  let direct = (diffuse + specular) * cam.lightColor.rgb * cam.lightColor.w * nDotL * shadow;

  let reflection = reflect(-v, n);
  let maxMip = f32(textureNumLevels(environmentMap) - 1);
  let lod = roughness * maxMip;
  let irradiance = textureSampleLevel(environmentMap, environmentSampler, n, maxMip).rgb;
  let prefiltered = textureSampleLevel(environmentMap, environmentSampler, reflection, lod).rgb;
  let ambientDiffuse = irradiance * base * (1.0 - metallic);
  let ambientSpecular = prefiltered * fresnelSchlick(nDotV, f0);
  let aoSample = textureSample(occlusionMap, materialMapSampler, input.uv).r;
  let ao = select(1.0, aoSample, pbr.mapFlags.z > 0.5);
  let emissiveSample = textureSample(emissiveMap, materialMapSampler, input.uv).rgb;
  let emissive = select(vec3f(0.0), emissiveSample * pbr.emissiveFactor.rgb, pbr.mapFlags.w > 0.5);
  let ambient = ((ambientDiffuse + ambientSpecular) * pbr.environmentIntensity + cam.ambient.rgb * base * (1.0 - metallic)) * ao;

  let mapped = toneMapAces(max((direct + ambient + emissive) * pbr.exposure, vec3f(0.0)));
  return vec4f(linearToSrgb(mapped), alpha);
}
`;
