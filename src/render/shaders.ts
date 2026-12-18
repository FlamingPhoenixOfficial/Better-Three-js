// WGSL shader sources: the culling compute shader and the main draw shader.

export const CAMERA_STRUCT = /* wgsl */ `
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
`;

const INSTANCE_STRUCT = /* wgsl */ `
struct Instance {
  r0: vec4f,
  r1: vec4f,
  r2: vec4f,
  color: vec4f,
};
`;

export const CULL_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${INSTANCE_STRUCT}

struct Params {
  count: u32,
  radius: f32,
  pad0: u32,
  pad1: u32,
};

@group(0) @binding(0) var<uniform> cam: Camera;
@group(1) @binding(0) var<uniform> params: Params;
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var<storage, read_write> visible: array<u32>;
@group(1) @binding(3) var<storage, read_write> args: array<atomic<u32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.count) {
    return;
  }
  let inst = instances[i];
  let center = vec3f(inst.r0.w, inst.r1.w, inst.r2.w);
  let sx = length(inst.r0.xyz);
  let sy = length(inst.r1.xyz);
  let sz = length(inst.r2.xyz);
  let r = params.radius * max(sx, max(sy, sz));
  for (var p = 0u; p < 6u; p = p + 1u) {
    let plane = cam.frustum[p];
    if (dot(plane.xyz, center) + plane.w < -r) {
      return;
    }
  }
  let slot = atomicAdd(&args[1], 1u);
  visible[slot] = i;
}
`;

export const MAIN_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${INSTANCE_STRUCT}

@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;

@group(1) @binding(0) var<storage, read> visible: array<u32>;
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var tex: texture_2d<f32>;
@group(1) @binding(3) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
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
  @builtin(instance_index) ii: u32,
) -> VOut {
  let inst = instances[visible[ii]];
  let lp = vec4f(position, 1.0);
  let wp = vec4f(dot(inst.r0, lp), dot(inst.r1, lp), dot(inst.r2, lp), 1.0);
  var out: VOut;
  out.pos = cam.viewProj * wp;
  out.normal = normalize(vec3f(
    dot(inst.r0.xyz, normal),
    dot(inst.r1.xyz, normal),
    dot(inst.r2.xyz, normal),
  ));
  out.uv = uv;
  out.color = inst.color;
  out.worldPos = wp.xyz;
  return out;
}

@vertex
fn vsShadow(
  @location(0) position: vec3f,
  @builtin(instance_index) ii: u32,
) -> @builtin(position) vec4f {
  let inst = instances[visible[ii]];
  let lp = vec4f(position, 1.0);
  let wp = vec4f(dot(inst.r0, lp), dot(inst.r1, lp), dot(inst.r2, lp), 1.0);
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
  let base = in.color * textureSample(tex, samp, in.uv);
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
  let color = base.rgb * (sky + diff) + spec;
  return vec4f(color, base.a);
}
`;
