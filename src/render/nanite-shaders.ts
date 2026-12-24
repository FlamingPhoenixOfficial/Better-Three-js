// Nanite-style virtual geometry shaders: a compute pass culls clusters and
// picks the LOD level on the GPU, then one indirect draw paints every visible
// cluster from storage buffers. No vertex or index buffers are bound.

import { CAMERA_STRUCT } from './shaders';

const CLUSTER_STRUCT = /* wgsl */ `
struct Cluster {
  center: vec3f,
  radius: f32,
  error: f32,
  indexOffset: u32,
  indexCount: u32,
  level: u32,
  pad0: u32,
  pad1: u32,
  pad2: u32,
  pad3: u32,
};

struct NaniteParams {
  r0: vec4f,
  r1: vec4f,
  r2: vec4f,
  color: vec4f,
  screenScale: f32,
  errorThreshold: f32,
  clusterCount: u32,
  lodCount: u32,
  lodErrors: array<vec4f, 2>,
  debugLod: f32,
  pad: f32,
};
`;

export const NANITE_CULL_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${CLUSTER_STRUCT}

@group(0) @binding(0) var<uniform> cam: Camera;
@group(1) @binding(0) var<uniform> obj: NaniteParams;
@group(1) @binding(1) var<storage, read> clusters: array<Cluster>;
@group(1) @binding(2) var<storage, read_write> visible: array<u32>;
@group(1) @binding(3) var<storage, read_write> args: array<atomic<u32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= obj.clusterCount) {
    return;
  }
  let c = clusters[i];
  let lp = vec4f(c.center, 1.0);
  let center = vec3f(dot(obj.r0, lp), dot(obj.r1, lp), dot(obj.r2, lp));
  let scale = max(length(obj.r0.xyz), max(length(obj.r1.xyz), length(obj.r2.xyz)));
  let radius = c.radius * scale;
  for (var p = 0u; p < 6u; p = p + 1u) {
    let plane = cam.frustum[p];
    if (dot(plane.xyz, center) + plane.w < -radius) {
      return;
    }
  }
  // Pick the coarsest LOD whose world-space error stays under the pixel threshold.
  let dist = max(length(cam.eye.xyz - center), 0.001);
  let maxError = obj.errorThreshold * dist / max(obj.screenScale, 0.001);
  var chosen = 0u;
  for (var l = 1u; l < obj.lodCount; l = l + 1u) {
    if (obj.lodErrors[l / 4u][l % 4u] <= maxError) {
      chosen = l;
    }
  }
  if (c.level != chosen) {
    return;
  }
  let slot = atomicAdd(&args[1], 1u);
  visible[slot] = i;
}
`;

export const NANITE_DRAW_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${CLUSTER_STRUCT}

@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;

@group(1) @binding(0) var<storage, read> clusters: array<Cluster>;
@group(1) @binding(1) var<storage, read> vertexData: array<f32>;
@group(1) @binding(2) var<storage, read> indices: array<u32>;
@group(1) @binding(3) var<storage, read> visible: array<u32>;
@group(1) @binding(4) var<uniform> obj: NaniteParams;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) normal: vec3f,
  @location(1) uv: vec2f,
  @location(2) color: vec4f,
  @location(3) worldPos: vec3f,
  @location(4) debugLod: f32,
  @location(5) level: f32,
};

fn lodColor(level: f32) -> vec3f {
  if (level < 0.5) { return vec3f(0.22, 0.85, 0.35); }
  if (level < 1.5) { return vec3f(0.95, 0.85, 0.2); }
  if (level < 2.5) { return vec3f(1.0, 0.55, 0.15); }
  if (level < 3.5) { return vec3f(0.95, 0.25, 0.3); }
  if (level < 4.5) { return vec3f(0.75, 0.3, 0.95); }
  return vec3f(0.2, 0.55, 1.0);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var out: VOut;
  let c = clusters[visible[ii]];
  if (vi >= c.indexCount) {
    // Padding triangle: collapse it outside clip space.
    out.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    out.normal = vec3f(0.0, 1.0, 0.0);
    out.uv = vec2f(0.0, 0.0);
    out.color = vec4f(0.0);
    out.worldPos = vec3f(0.0);
    out.debugLod = 0.0;
    out.level = 0.0;
    return out;
  }
  let base = indices[c.indexOffset + vi] * 8u;
  let pos = vec3f(vertexData[base], vertexData[base + 1u], vertexData[base + 2u]);
  let normal = vec3f(vertexData[base + 3u], vertexData[base + 4u], vertexData[base + 5u]);
  let lp = vec4f(pos, 1.0);
  let wp = vec4f(dot(obj.r0, lp), dot(obj.r1, lp), dot(obj.r2, lp), 1.0);
  out.pos = cam.viewProj * wp;
  out.normal = normalize(vec3f(
    dot(obj.r0.xyz, normal),
    dot(obj.r1.xyz, normal),
    dot(obj.r2.xyz, normal),
  ));
  out.uv = vec2f(vertexData[base + 6u], vertexData[base + 7u]);
  out.color = obj.color;
  out.worldPos = wp.xyz;
  out.debugLod = obj.debugLod;
  out.level = f32(c.level);
  return out;
}

@vertex
fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let c = clusters[visible[ii]];
  if (vi >= c.indexCount) {
    return vec4f(2.0, 2.0, 2.0, 1.0);
  }
  let base = indices[c.indexOffset + vi] * 8u;
  let pos = vec3f(vertexData[base], vertexData[base + 1u], vertexData[base + 2u]);
  let lp = vec4f(pos, 1.0);
  let wp = vec4f(dot(obj.r0, lp), dot(obj.r1, lp), dot(obj.r2, lp), 1.0);
  return cam.lightViewProj * wp;
}

fn shadowFactor(worldPos: vec3f, ndl: f32) -> f32 {
  if (cam.misc.x < 0.5) {
    return 1.0;
  }
  let lp = cam.lightViewProj * vec4f(worldPos, 1.0);
  if (lp.w <= 0.0) {
    return 1.0;
  }
  let ndc = lp.xyz / lp.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, -ndc.y * 0.5 + 0.5);
  let inside = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 && ndc.z >= 0.0 && ndc.z <= 1.0;
  if (!inside) {
    return 1.0;
  }
  let bias = 0.0012 + 0.0025 * (1.0 - ndl);
  let texel = 1.0 / 2048.0;
  var sum = 0.0;
  for (var y = -1; y <= 1; y = y + 1) {
    for (var x = -1; x <= 1; x = x + 1) {
      let off = vec2f(f32(x), f32(y)) * texel;
      sum = sum + textureSampleCompareLevel(shadowMap, shadowSamp, uv + off, ndc.z - bias);
    }
  }
  return sum / 9.0;
}

@fragment
fn fs(in: VOut) -> @location(0) vec4f {
  if (in.debugLod > 0.5) {
    return vec4f(lodColor(in.level), 1.0);
  }
  let n = normalize(in.normal);
  let l = normalize(cam.lightDir.xyz);
  let v = normalize(cam.eye.xyz - in.worldPos);
  let h = normalize(l + v);
  let ndl = max(dot(n, l), 0.0);
  let ndh = max(dot(n, h), 0.0);
  let lit = shadowFactor(in.worldPos, ndl);
  let sky = cam.ambient.rgb * (0.55 + 0.45 * n.y);
  let light = cam.lightColor.rgb * cam.lightColor.w;
  let diff = light * ndl * lit;
  let spec = light * pow(ndh, 48.0) * 0.35 * ndl * lit;
  let color = in.color.rgb * (sky + diff) + spec;
  return vec4f(color, 1.0);
}
`;
