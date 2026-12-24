import { a as e, c as t, i as n, n as r, o as i, r as a, s as o, t as s } from "./gltf-DMWPBEIV.js";
import { MaterialSystem as c, ShaderMaterial as l } from "./materials.js";
import { AutomaticPostProcessing as u, WGSL_AUTOMATIC_DEPTH_OF_FIELD as d, WGSL_AUTOMATIC_POST_PROCESSING as f } from "./automatic-post-processing.js";
import { ShaderCompilationError as p, WGSL_MESH_MATERIAL as m, WGSL_PBR_MESH as h, compileWGSL as g, normalizeWGSLSource as _ } from "./shaders.js";
import { createPbrMeshMaterial as v } from "./pbr.js";
import { WGSL_BLOOM_COMPOSITE as y, WGSL_BLOOM_THRESHOLD as b, WGSL_DEPTH_OF_FIELD as x, WGSL_GAUSSIAN_BLUR as S, WGSL_SCREEN_SPACE as C, createComputePass as w, createFullscreenPass as T } from "./post-processing.js";
import { CompiledRenderGraph as E, RenderGraph as D } from "./render-graph.js";
import { WGSL_ENVIRONMENT_PREFILTER as ee, WGSL_EQUIRECT_TO_CUBE as O, createEnvironmentMap as k } from "./environment.js";
// src/gpu/device.ts
var A = class extends Error {
	constructor(e) {
		super(e), this.name = "WebGPUUnsupportedError";
	}
};
function te() {
	return typeof navigator < "u" && "gpu" in navigator && !!navigator.gpu;
}
async function ne(e) {
	if (!te()) throw new A("This browser has no WebGPU. Use a recent Chrome, Edge, Firefox or Safari.");
	let t = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
	if (!t) throw new A("WebGPU is present, but this device has no usable graphics adapter.");
	let n = t.features.has("timestamp-query"), r = await t.requestDevice(n ? { requiredFeatures: ["timestamp-query"] } : {}), i = e.getContext("webgpu");
	if (!i) throw new A("Could not get a WebGPU context from the canvas.");
	let a = navigator.gpu.getPreferredCanvasFormat();
	return i.configure({
		device: r,
		format: a,
		alphaMode: "opaque"
	}), {
		device: r,
		context: i,
		format: a,
		canvas: e,
		timestamps: n
	};
}
function re(e, t) {
	let n = document.createElement("div");
	n.setAttribute("role", "alert"), n.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif;color:#f3f6fb;background:rgba(10,14,22,0.94);z-index:50;white-space:pre-wrap", n.textContent = e;
	let r = t ?? document.body;
	return getComputedStyle(r).position === "static" && (r.style.position = "relative"), r.appendChild(n), n;
}
// src/core/math.ts
function j(e, t, n) {
	return e < t ? t : e > n ? n : e;
}
function M(e, t) {
	let n = e[0], r = e[1], i = e[2], a = e[3], o = t[0], s = t[1], c = t[2], l = t[3];
	return [
		a * o + n * l + r * c - i * s,
		a * s - n * c + r * l + i * o,
		a * c + n * s - r * o + i * l,
		a * l - n * o - r * s - i * c
	];
}
function N(e, t, n) {
	let r = Math.cos(e * .5), i = Math.sin(e * .5), a = Math.cos(t * .5), o = Math.sin(t * .5), s = Math.cos(n * .5), c = Math.sin(n * .5);
	return M([
		0,
		o,
		0,
		a
	], M([
		i,
		0,
		0,
		r
	], [
		0,
		0,
		c,
		s
	]));
}
function ie(e, t, n, r) {
	let i = e[0], a = e[1], o = e[2], s = e[3], c = 2 * (a * r - o * n), l = 2 * (o * t - i * r), u = 2 * (i * n - a * t);
	return [
		t + s * c + (a * u - o * l),
		n + s * l + (o * c - i * u),
		r + s * u + (i * l - a * c)
	];
}
function P(e, t, n, r, i, a, o, s, c, l, u, d) {
	let f = a + a, p = o + o, m = s + s, h = a * f, g = a * p, _ = a * m, v = o * p, y = o * m, b = s * m, x = c * f, S = c * p, C = c * m;
	e[t] = (1 - (v + b)) * l, e[t + 1] = (g - C) * u, e[t + 2] = (_ + S) * d, e[t + 3] = n, e[t + 4] = (g + C) * l, e[t + 5] = (1 - (h + b)) * u, e[t + 6] = (y - x) * d, e[t + 7] = r, e[t + 8] = (_ - S) * l, e[t + 9] = (y + x) * u, e[t + 10] = (1 - (h + v)) * d, e[t + 11] = i;
}
function F(e, t, n, r) {
	let i = 1 / Math.tan(e * .5), a = /* @__PURE__ */ new Float32Array(16);
	return a[0] = i / t, a[5] = i, a[10] = r / (n - r), a[11] = -1, a[14] = r * n / (n - r), a;
}
function ae(e, t, n, r, i, a) {
	let o = /* @__PURE__ */ new Float32Array(16);
	return o[0] = 2 / (t - e), o[5] = 2 / (r - n), o[10] = 1 / (i - a), o[12] = -(t + e) / (t - e), o[13] = -(r + n) / (r - n), o[14] = i / (i - a), o[15] = 1, o;
}
function I(e, t, n = [
	0,
	1,
	0
]) {
	let r = t[0] - e[0], i = t[1] - e[1], a = t[2] - e[2], o = Math.hypot(r, i, a);
	o < 1e-8 && (i = r = 0, a = -1, o = 1), r /= o, i /= o, a /= o;
	let s = i * n[2] - a * n[1], c = a * n[0] - r * n[2], l = r * n[1] - i * n[0];
	(o = Math.hypot(s, c, l)) < 1e-8 && (s = 1, l = c = 0, o = 1), s /= o, c /= o, l /= o;
	let u = c * a - l * i, d = l * r - s * a, f = s * i - c * r, p = /* @__PURE__ */ new Float32Array(16);
	return p[0] = s, p[1] = u, p[2] = -r, p[3] = 0, p[4] = c, p[5] = d, p[6] = -i, p[7] = 0, p[8] = l, p[9] = f, p[10] = -a, p[11] = 0, p[12] = -(s * e[0] + c * e[1] + l * e[2]), p[13] = -(u * e[0] + d * e[1] + f * e[2]), p[14] = r * e[0] + i * e[1] + a * e[2], p[15] = 1, p;
}
function L(e, t) {
	let n = /* @__PURE__ */ new Float32Array(16);
	for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) n[r * 4 + i] = e[i] * t[r * 4] + e[4 + i] * t[r * 4 + 1] + e[8 + i] * t[r * 4 + 2] + e[12 + i] * t[r * 4 + 3];
	return n;
}
function R(e, t = /* @__PURE__ */ new Float32Array(24)) {
	let n = e[0], r = e[4], i = e[8], a = e[12], o = e[1], s = e[5], c = e[9], l = e[13], u = e[2], d = e[6], f = e[10], p = e[14], m = e[3], h = e[7], g = e[11], _ = e[15], v = [
		[
			m + n,
			h + r,
			g + i,
			_ + a
		],
		[
			m - n,
			h - r,
			g - i,
			_ - a
		],
		[
			m + o,
			h + s,
			g + c,
			_ + l
		],
		[
			m - o,
			h - s,
			g - c,
			_ - l
		],
		[
			u,
			d,
			f,
			p
		],
		[
			m - u,
			h - d,
			g - f,
			_ - p
		]
	];
	for (let e = 0; e < 6; e++) {
		let n = v[e], r = Math.hypot(n[0], n[1], n[2]) || 1;
		t[e * 4] = n[0] / r, t[e * 4 + 1] = n[1] / r, t[e * 4 + 2] = n[2] / r, t[e * 4 + 3] = n[3] / r;
	}
	return t;
}
// src/core/color.ts
function z(e) {
	if (typeof e == "number") {
		let [t, n, r] = function(e) {
			return [
				(e >> 16 & 255) / 255,
				(e >> 8 & 255) / 255,
				(e & 255) / 255
			];
		}(e);
		return [
			t,
			n,
			r,
			1
		];
	}
	return [
		e[0],
		e[1],
		e[2],
		e[3] ?? 1
	];
}
// src/render/shaders.ts
var B = "\nstruct Camera {\n  viewProj: mat4x4f,\n  lightViewProj: mat4x4f,\n  frustum: array<vec4f, 6>,\n  eye: vec4f,\n  lightDir: vec4f,\n  lightColor: vec4f,\n  ambient: vec4f,\n  misc: vec4f,\n  camRight: vec4f,\n  camUp: vec4f,\n  camForward: vec4f,\n};\n", V = "\nstruct Instance {\n  r0: vec4f,\n  r1: vec4f,\n  r2: vec4f,\n  color: vec4f,\n};\n", oe = `
${B}
${V}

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
`, se = `
${B}
${V}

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
`, H = "\nstruct Emitter {\n  originSpread: vec4f,\n  velocity: vec4f,\n  gravityDrag: vec4f,\n  lifeSize: vec4f,\n  colorA: vec4f,\n  colorB: vec4f,\n  timing: vec4f,\n  counts: vec4<u32>,\n  motion: vec4f,\n  spawn: vec4f,\n};\n", U = "\nstruct Particle {\n  posLife: vec4f,\n  velMax: vec4f,\n  misc: vec4f,\n};\n", ce = `
${H}
${U}

@group(0) @binding(0) var<uniform> e: Emitter;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> spawnCounter: atomic<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> visible: array<u32>;

fn hashU(x: u32) -> u32 {
  var v = x * 747796405u + 2891336453u;
  v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (v >> 22u) ^ v;
}

fn unit(x: u32) -> f32 {
  return min(f32(hashU(x)) * 2.3283064e-10, 0.99999994);
}

fn dir3(a: f32, b: f32) -> vec3f {
  let z = 2.0 * a - 1.0;
  let r = sqrt(max(0.0, 1.0 - z * z));
  let phi = 6.28318530718 * b;
  return vec3f(r * cos(phi), z, r * sin(phi));
}

@compute @workgroup_size(64)
fn simulate(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= e.counts.y) {
    return;
  }
  let dt = e.timing.x;
  var p = particles[i];
  let life = p.posLife.w - dt;
  if (life > 0.0) {
    var pos = p.posLife.xyz + p.velMax.xyz * dt;
    var vel = p.velMax.xyz + e.gravityDrag.xyz * dt;
    if (e.motion.y > 0.0) {
      let phase = e.timing.z + p.misc.w * 6.2831853;
      let field = vec3f(
        sin(pos.y * 0.71 + phase),
        cos(pos.z * 0.63 - phase),
        sin(pos.x * 0.79 + phase * 0.73)
      );
      vel = vel + field * (e.motion.y * dt);
    }
    vel = vel * exp(-max(0.0, e.gravityDrag.w) * dt);
    p.misc.y = p.misc.y + p.misc.z * dt;
    p.posLife = vec4f(pos, life);
    p.velMax = vec4f(vel, p.velMax.w);
    particles[i] = p;
    let outSlot = atomicAdd(&args[1], 1u);
    visible[outSlot] = i;
    return;
  }
  // Dead particle: respawn it while this frame's spawn budget lasts.
  if (e.counts.x == 0u) {
    return;
  }
  let taken = atomicAdd(&spawnCounter, 1u);
  if (taken >= e.counts.x) {
    return;
  }
  let seed = hashU(i * 747796405u + e.counts.z * 362437u + 13u);
  let spawnDir = dir3(unit(seed), unit(seed + 1u));
  var velDir = dir3(unit(seed + 2u), unit(seed + 3u));
  let radius = pow(unit(seed + 4u), 0.3333333) * e.originSpread.w;
  var pos = e.originSpread.xyz + spawnDir * radius;
  if (e.spawn.x > 0.5 && e.spawn.x < 1.5) {
    let offset = (vec3f(unit(seed + 11u), unit(seed + 12u), unit(seed + 13u)) * 2.0 - 1.0) * e.originSpread.w;
    pos = e.originSpread.xyz + offset;
  } else if (e.spawn.x > 1.5) {
    let phi = 6.2831853 * unit(seed + 11u);
    let radial = sqrt(unit(seed + 12u)) * e.originSpread.w;
    pos = e.originSpread.xyz + vec3f(cos(phi) * radial, 0.0, sin(phi) * radial);
    let cosTheta = mix(1.0, cos(e.spawn.y), unit(seed + 13u));
    let sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
    velDir = vec3f(cos(phi) * sinTheta, cosTheta, sin(phi) * sinTheta);
  }
  let vel = e.velocity.xyz + velDir * (e.velocity.w * unit(seed + 5u));
  let lifeNew = mix(e.lifeSize.x, e.lifeSize.y, unit(seed + 6u));
  let sizeMul = 0.65 + 0.7 * unit(seed + 7u);
  p.posLife = vec4f(pos, lifeNew);
  p.velMax = vec4f(vel, lifeNew);
  let rotation = mix(e.motion.z, e.motion.w, unit(seed + 8u));
  let spin = e.motion.x * (0.75 + 0.5 * unit(seed + 9u));
  p.misc = vec4f(sizeMul, rotation, spin, unit(seed + 10u));
  particles[i] = p;
  let outSlot = atomicAdd(&args[1], 1u);
  visible[outSlot] = i;
}
`, le = `
${B}
${H}
${U}

@group(0) @binding(0) var<uniform> cam: Camera;
@group(1) @binding(0) var<uniform> e: Emitter;
@group(1) @binding(1) var<storage, read> particles: array<Particle>;
@group(1) @binding(2) var<storage, read> visible: array<u32>;
@group(1) @binding(3) var spriteTex: texture_2d<f32>;
@group(1) @binding(4) var spriteSamp: sampler;

struct POut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
};

@vertex
fn vsParticles(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> POut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0),
    vec2f(1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, 1.0),
  );
  let c0 = corners[vi];
  let p = particles[visible[ii]];
  let cs = cos(p.misc.y);
  let sn = sin(p.misc.y);
  let c = vec2f(c0.x * cs - c0.y * sn, c0.x * sn + c0.y * cs);
  let maxLife = max(p.velMax.w, 0.0001);
  let t = clamp(1.0 - p.posLife.w / maxLife, 0.0, 1.0);
  let half = mix(e.lifeSize.z, e.lifeSize.w, t) * p.misc.x * 0.5;
  let world = p.posLife.xyz + (cam.camRight.xyz * c.x + cam.camUp.xyz * c.y) * half;
  let col = mix(e.colorA, e.colorB, t);
  let fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.75, 1.0, t));
  let alpha = col.a * fade;
  var out: POut;
  out.pos = cam.viewProj * vec4f(world, 1.0);
  // Sprite UV: top of the quad samples the top of the texture.
  out.uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  out.color = vec4f(col.rgb * (alpha * e.timing.y), alpha);
  return out;
}

@fragment
fn fsParticles(in: POut) -> @location(0) vec4f {
  return in.color * textureSample(spriteTex, spriteSamp, in.uv);
}
`, ue = `
${B}
${H}
${U}

const BUCKETS: u32 = 2048u;

@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var<uniform> e: Emitter;
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(0) @binding(3) var<storage, read_write> visible: array<u32>;
@group(0) @binding(4) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> sorted: array<u32>;
@group(0) @binding(6) var<storage, read_write> buckets: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> range: array<atomic<u32>>;

var<workgroup> scan: array<u32, 256>;

fn depthOf(pos: vec3f) -> f32 {
  return max(0.0, dot(pos - cam.eye.xyz, cam.camForward.xyz));
}

fn bucketOf(depth: f32) -> u32 {
  let minD = bitcast<f32>(atomicLoad(&range[0]));
  let maxD = bitcast<f32>(atomicLoad(&range[1]));
  let span = max(maxD - minD, 1e-6);
  let t = clamp((depth - minD) / span, 0.0, 1.0);
  return min(BUCKETS - 1u, u32(t * f32(BUCKETS - 1u)));
}

@compute @workgroup_size(256)
fn sortClear(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i < BUCKETS) {
    atomicStore(&buckets[i], 0u);
  }
  if (i == 0u) {
    atomicStore(&range[0], 0xFFFFFFFFu);
    atomicStore(&range[1], 0u);
  }
}

@compute @workgroup_size(256)
fn sortRange(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= atomicLoad(&args[1])) {
    return;
  }
  let depth = depthOf(particles[visible[i]].posLife.xyz);
  let bits = bitcast<u32>(depth);
  atomicMin(&range[0], bits);
  atomicMax(&range[1], bits);
}

@compute @workgroup_size(256)
fn sortCount(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= atomicLoad(&args[1])) {
    return;
  }
  let depth = depthOf(particles[visible[i]].posLife.xyz);
  let b = bucketOf(depth);
  atomicAdd(&buckets[b], 1u);
}

@compute @workgroup_size(256)
fn sortScan(@builtin(local_invocation_id) lid: vec3u) {
  let t = lid.x;
  let per = BUCKETS / 256u;
  // Reverse order: bucket BUCKETS-1 (farthest) gets offset 0.
  var sum = 0u;
  for (var k = 0u; k < per; k = k + 1u) {
    let b = BUCKETS - 1u - (t * per + k);
    sum = sum + atomicLoad(&buckets[b]);
  }
  scan[t] = sum;
  workgroupBarrier();
  var step = 1u;
  for (var s = 0u; s < 8u; s = s + 1u) {
    let v = scan[t];
    var prev = 0u;
    if (t >= step) {
      prev = scan[t - step];
    }
    workgroupBarrier();
    if (t >= step) {
      scan[t] = v + prev;
    }
    workgroupBarrier();
    step = step << 1u;
  }
  var offset = scan[t] - sum;
  for (var k = 0u; k < per; k = k + 1u) {
    let b = BUCKETS - 1u - (t * per + k);
    let c = atomicLoad(&buckets[b]);
    atomicStore(&buckets[b], offset);
    offset = offset + c;
  }
}

@compute @workgroup_size(256)
fn sortScatter(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= atomicLoad(&args[1])) {
    return;
  }
  let idx = visible[i];
  let depth = depthOf(particles[idx].posLife.xyz);
  let b = bucketOf(depth);
  let slot = atomicAdd(&buckets[b], 1u);
  sorted[slot] = idx;
}

@compute @workgroup_size(256)
fn sortGather(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= atomicLoad(&args[1])) {
    return;
  }
  visible[i] = sorted[i];
}
`, W = 48, G = 160, K = 64, q = 2048, J = 256, de = /* @__PURE__ */ new Uint32Array(1), et = new Uint32Array([
	6,
	0,
	0,
	0
]), tt = class {
	host;
	max;
	live = 0;
	blend = "add";
	active = !0;
	rate = 0;
	intensity = 1;
	texture;
	sort;
	at = [
		0,
		0,
		0
	];
	spread = 0;
	velocity = [
		0,
		0,
		0
	];
	speed = 0;
	gravity = [
		0,
		0,
		0
	];
	drag = 0;
	lifeMin = .5;
	lifeMax = 1.2;
	sizeStart = .3;
	sizeEnd = 0;
	rotationMin = 0;
	rotationMax = Math.PI * 2;
	spin = 0;
	turbulence = 0;
	shape = "sphere";
	coneAngle = Math.PI / 6;
	colorA = [
		1,
		1,
		1,
		1
	];
	colorB = [
		0,
		0,
		0,
		0
	];
	autoRate = !0;
	pending = 0;
	time = 0;
	frame = 0;
	disposed = !1;
	device;
	particlesBuffer;
	visibleBuffer;
	argsBuffer;
	counterBuffer;
	uniformBuffer;
	readBuffer;
	uniformData = new ArrayBuffer(G);
	uF32 = new Float32Array(this.uniformData);
	uU32 = new Uint32Array(this.uniformData);
	simBind;
	drawBind;
	sortBuffer;
	bucketsBuffer;
	rangeBuffer;
	sortBind;
	copying = !1;
	readBusy = !1;
	constructor(e, t = {}) {
		this.host = e;
		let n = e.device;
		this.device = n, this.texture = t.texture ?? e.glowTexture;
		let r = !!t.sort;
		this.sort = r;
		let i = Math.floor(n.limits.maxStorageBufferBindingSize / W), a = n.limits.maxComputeWorkgroupsPerDimension * K, o = Math.floor(t.max ?? 1e4);
		this.max = Math.max(1, Math.min(Number.isFinite(o) ? o : 1e4, i, a)), this.particlesBuffer = n.createBuffer({
			size: this.max * W,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
		}), this.visibleBuffer = n.createBuffer({
			size: this.max * 4,
			usage: GPUBufferUsage.STORAGE
		}), this.argsBuffer = n.createBuffer({
			size: 16,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
		}), this.counterBuffer = n.createBuffer({
			size: 4,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
		}), this.uniformBuffer = n.createBuffer({
			size: G,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		}), this.readBuffer = n.createBuffer({
			size: 16,
			usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
		}), this.simBind = n.createBindGroup({
			layout: e.simLayout,
			entries: [
				{
					binding: 0,
					resource: { buffer: this.uniformBuffer }
				},
				{
					binding: 1,
					resource: { buffer: this.particlesBuffer }
				},
				{
					binding: 2,
					resource: { buffer: this.counterBuffer }
				},
				{
					binding: 3,
					resource: { buffer: this.argsBuffer }
				},
				{
					binding: 4,
					resource: { buffer: this.visibleBuffer }
				}
			]
		}), this.drawBind = this.createDrawBind(), n.queue.writeBuffer(this.argsBuffer, 0, et);
		let s = null, c = null, l = null, u = null;
		r && (s = n.createBuffer({
			size: this.max * 4,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
		}), c = n.createBuffer({
			size: q * 4,
			usage: GPUBufferUsage.STORAGE
		}), l = n.createBuffer({
			size: 8,
			usage: GPUBufferUsage.STORAGE
		}), u = n.createBindGroup({
			layout: e.sortLayout,
			entries: [
				{
					binding: 0,
					resource: { buffer: e.cameraBuffer }
				},
				{
					binding: 1,
					resource: { buffer: this.uniformBuffer }
				},
				{
					binding: 2,
					resource: { buffer: this.particlesBuffer }
				},
				{
					binding: 3,
					resource: { buffer: this.visibleBuffer }
				},
				{
					binding: 4,
					resource: { buffer: this.argsBuffer }
				},
				{
					binding: 5,
					resource: { buffer: s }
				},
				{
					binding: 6,
					resource: { buffer: c }
				},
				{
					binding: 7,
					resource: { buffer: l }
				}
			]
		})), this.sortBuffer = s, this.bucketsBuffer = c, this.rangeBuffer = l, this.sortBind = u, this.apply(t), t.prewarm && t.prewarm > 0 && this.prewarm(t.prewarm);
	}
	set(e) {
		return this.disposed || this.apply(e), this;
	}
	burst(e = this.max) {
		return this.disposed || (this.pending = Math.min(this.max, this.pending + Math.max(0, e))), this;
	}
	clear() {
		if (this.disposed) return this;
		let e = this.device.createCommandEncoder({ label: "vfx-clear" });
		return e.clearBuffer(this.particlesBuffer), this.device.queue.submit([e.finish()]), this.pending = 0, this.live = 0, this;
	}
	prewarm(e) {
		if (this.disposed || e <= 0) return this;
		let t = Math.min(240, Math.max(1, Math.round(e * 60))), n = e / t;
		for (let e = 0; e < t; e++) {
			let e = this.device.createCommandEncoder();
			this.simulate(e, n, !1), this.device.queue.submit([e.finish()]);
		}
		return this;
	}
	dispose() {
		this.disposed || (this.disposed = !0, this.host.remove(this), this.particlesBuffer.destroy(), this.visibleBuffer.destroy(), this.argsBuffer.destroy(), this.counterBuffer.destroy(), this.uniformBuffer.destroy(), this.readBuffer.destroy(), this.sortBuffer?.destroy(), this.bucketsBuffer?.destroy(), this.rangeBuffer?.destroy());
	}
	simulate(e, t, n = !0) {
		if (this.disposed) return;
		this.active && (this.pending += this.rate * t);
		let r = 0;
		this.pending >= 1 && (r = Math.min(this.max, Math.floor(this.pending)), this.pending = Math.max(0, this.pending - r)), this.frame = this.frame + 1 >>> 0, this.time += t;
		let i = this.uF32;
		i[0] = this.at[0], i[1] = this.at[1], i[2] = this.at[2], i[3] = this.spread, i[4] = this.velocity[0], i[5] = this.velocity[1], i[6] = this.velocity[2], i[7] = this.speed, i[8] = this.gravity[0], i[9] = this.gravity[1], i[10] = this.gravity[2], i[11] = this.drag, i[12] = this.lifeMin, i[13] = this.lifeMax, i[14] = this.sizeStart, i[15] = this.sizeEnd, i[16] = this.colorA[0], i[17] = this.colorA[1], i[18] = this.colorA[2], i[19] = this.colorA[3], i[20] = this.colorB[0], i[21] = this.colorB[1], i[22] = this.colorB[2], i[23] = this.colorB[3], i[24] = t, i[25] = this.intensity, i[26] = this.time, i[27] = 0;
		let a = this.uU32;
		a[28] = r, a[29] = this.max, a[30] = this.frame, a[31] = 0, i[32] = this.spin, i[33] = this.turbulence, i[34] = this.rotationMin, i[35] = this.rotationMax, i[36] = this.shape === "box" ? 1 : this.shape === "cone" ? 2 : 0, i[37] = this.coneAngle;
		let o = this.device.queue;
		o.writeBuffer(this.uniformBuffer, 0, this.uniformData), o.writeBuffer(this.counterBuffer, 0, de), o.writeBuffer(this.argsBuffer, 0, et);
		let s = e.beginComputePass();
		if (s.setPipeline(this.host.simPipeline), s.setBindGroup(0, this.simBind), s.dispatchWorkgroups(Math.ceil(this.max / K)), this.sortBind) {
			let e = this.host, t = Math.ceil(this.max / J);
			s.setBindGroup(0, this.sortBind), s.setPipeline(e.sortClearPipeline), s.dispatchWorkgroups(Math.ceil(q / J)), s.setPipeline(e.sortRangePipeline), s.dispatchWorkgroups(t), s.setPipeline(e.sortCountPipeline), s.dispatchWorkgroups(t), s.setPipeline(e.sortScanPipeline), s.dispatchWorkgroups(1), s.setPipeline(e.sortScatterPipeline), s.dispatchWorkgroups(t), s.setPipeline(e.sortGatherPipeline), s.dispatchWorkgroups(t);
		}
		s.end(), n && !this.readBusy && (e.copyBufferToBuffer(this.argsBuffer, 0, this.readBuffer, 0, 16), this.copying = !0);
	}
	afterSubmit() {
		if (this.disposed || !this.copying || this.readBusy) return;
		this.copying = !1, this.readBusy = !0;
		let e = this.readBuffer;
		e.mapAsync(GPUMapMode.READ).then(() => {
			if (this.disposed) {
				this.readBusy = !1;
				return;
			}
			let t = new Uint32Array(e.getMappedRange());
			this.live = t[1] ?? 0, e.unmap(), this.readBusy = !1;
		}).catch(() => {
			this.readBusy = !1;
		});
	}
	draw(e) {
		return !this.disposed && (e.setPipeline(this.host.pipelines[this.blend]), e.setBindGroup(0, this.host.cameraBind), e.setBindGroup(1, this.drawBind), e.drawIndirect(this.argsBuffer, 0), !0);
	}
	createDrawBind() {
		return this.device.createBindGroup({
			layout: this.host.emitterLayout,
			entries: [
				{
					binding: 0,
					resource: { buffer: this.uniformBuffer }
				},
				{
					binding: 1,
					resource: { buffer: this.particlesBuffer }
				},
				{
					binding: 2,
					resource: { buffer: this.visibleBuffer }
				},
				{
					binding: 3,
					resource: this.texture.gpu.createView()
				},
				{
					binding: 4,
					resource: this.host.vfxSampler
				}
			]
		});
	}
	apply(e) {
		if (e.texture !== void 0 && e.texture !== this.texture && (this.texture = e.texture, this.drawBind = this.createDrawBind()), e.at && (this.at = [
			e.at[0],
			e.at[1],
			e.at[2]
		]), e.spread !== void 0 && (this.spread = Math.max(0, e.spread)), e.velocity && (this.velocity = [
			e.velocity[0],
			e.velocity[1],
			e.velocity[2]
		]), e.speed !== void 0 && (this.speed = Math.max(0, e.speed)), e.gravity && (this.gravity = [
			e.gravity[0],
			e.gravity[1],
			e.gravity[2]
		]), e.drag !== void 0 && (this.drag = Math.max(0, e.drag)), e.life !== void 0) {
			if (typeof e.life == "number") this.lifeMin = this.lifeMax = Math.max(.01, e.life);
			else {
				let t = Math.max(.01, e.life[0]), n = Math.max(.01, e.life[1]);
				this.lifeMin = Math.min(t, n), this.lifeMax = Math.max(t, n);
			}
		}
		e.size !== void 0 && (typeof e.size == "number" ? this.sizeStart = this.sizeEnd = Math.max(0, e.size) : (this.sizeStart = Math.max(0, e.size[0]), this.sizeEnd = Math.max(0, e.size[1]))), e.color !== void 0 && (this.colorA = z(e.color)), e.colorEnd !== void 0 && (this.colorB = z(e.colorEnd)), e.rotation !== void 0 && (typeof e.rotation == "number" ? this.rotationMin = this.rotationMax = e.rotation : (this.rotationMin = Math.min(e.rotation[0], e.rotation[1]), this.rotationMax = Math.max(e.rotation[0], e.rotation[1]))), e.shape !== void 0 && (this.shape = e.shape), e.coneAngle !== void 0 && (this.coneAngle = Math.max(0, Math.min(Math.PI, e.coneAngle))), e.spin !== void 0 && (this.spin = e.spin), e.turbulence !== void 0 && (this.turbulence = Math.max(0, e.turbulence)), e.blend !== void 0 && (this.blend = e.blend === "alpha" ? "alpha" : "add"), e.intensity !== void 0 && (this.intensity = Math.max(0, e.intensity)), e.active !== void 0 && (this.active = !!e.active), e.rate !== void 0 && (this.rate = Math.max(0, e.rate), this.autoRate = !1), this.autoRate && (this.rate = this.max / Math.max(.05, (this.lifeMin + this.lifeMax) * .5));
	}
}, Y = "\nstruct Cluster {\n  center: vec3f,\n  radius: f32,\n  error: f32,\n  indexOffset: u32,\n  indexCount: u32,\n  level: u32,\n  pad0: u32,\n  pad1: u32,\n  pad2: u32,\n  pad3: u32,\n};\n\nstruct NaniteParams {\n  r0: vec4f,\n  r1: vec4f,\n  r2: vec4f,\n  color: vec4f,\n  screenScale: f32,\n  errorThreshold: f32,\n  clusterCount: u32,\n  lodCount: u32,\n  lodErrors: array<vec4f, 2>,\n  debugLod: f32,\n  pad: f32,\n};\n", nt = `
${B}
${Y}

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
`, rt = `
${B}
${Y}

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
`, it = 12, at = 48, X = 8, ot = 128, st = 64, ct = 6, lt = 64;
function ut(e) {
	let t = 1e400, n = 1e400, r = 1e400, i = -1e400, a = -1e400, o = -1e400;
	for (let s = 0; s < e.length; s += X) {
		let c = e[s], l = e[s + 1], u = e[s + 2];
		c < t && (t = c), c > i && (i = c), l < n && (n = l), l > a && (a = l), u < r && (r = u), u > o && (o = u);
	}
	return {
		cx: (t + i) * .5,
		cy: (n + a) * .5,
		cz: (r + o) * .5,
		extent: Math.max(i - t, a - n, o - r) * .5 || .5
	};
}
function dt(e, t, n, r) {
	let { cx: i, cy: a, cz: o, extent: s } = r, c = e.vertices.length / X, l = new Int32Array(c);
	for (let t = 0; t < c; t++) {
		let r = t * X, c = Math.floor(((e.vertices[r] - i) / (2 * s) + .5) * n), u = Math.floor(((e.vertices[r + 1] - a) / (2 * s) + .5) * n), d = Math.floor(((e.vertices[r + 2] - o) / (2 * s) + .5) * n);
		c < 0 ? c = 0 : c >= n && (c = n - 1), u < 0 ? u = 0 : u >= n && (u = n - 1), d < 0 ? d = 0 : d >= n && (d = n - 1), l[t] = (d * n + u) * n + c;
	}
	let u = new Int32Array(c).fill(-1), d = (e) => {
		let t = e;
		for (; u[t] !== -1;) t = u[t];
		for (; u[e] !== -1 && u[e] !== t;) {
			let n = u[e];
			u[e] = t, e = n;
		}
		return t;
	}, f = (e, t) => {
		let n = d(e), r = d(t);
		n !== r && (n < r ? u[r] = n : u[n] = r);
	}, p = e.indices.length / 3;
	for (let t = 0; t < p; t++) {
		let n = e.indices[t * 3], r = e.indices[t * 3 + 1], i = e.indices[t * 3 + 2];
		l[n] === l[r] && f(n, r), l[r] === l[i] && f(r, i), l[n] === l[i] && f(n, i);
	}
	let m = new Int32Array(c).fill(-1), h = [];
	for (let t = 0; t < c; t++) {
		let n = d(t), r = m[n];
		if (r === -1) {
			r = h.length / 9, m[n] = r;
			for (let e = 0; e < 9; e++) h.push(0);
		}
		let i = t * X, a = r * 9;
		h[a] += e.vertices[i], h[a + 1] += e.vertices[i + 1], h[a + 2] += e.vertices[i + 2], h[a + 3] += e.vertices[i + 3], h[a + 4] += e.vertices[i + 4], h[a + 5] += e.vertices[i + 5], h[a + 6] += e.vertices[i + 6], h[a + 7] += e.vertices[i + 7], h[a + 8] += 1;
	}
	let g = new Int32Array(c);
	for (let e = 0; e < c; e++) g[e] = m[d(e)];
	let _ = h.length / 9, v = new Float32Array(_ * X);
	for (let e = 0; e < _; e++) {
		let t = e * 9, n = 1 / h[t + 8], r = e * X;
		v[r] = h[t] * n, v[r + 1] = h[t + 1] * n, v[r + 2] = h[t + 2] * n;
		let i = h[t + 3], a = h[t + 4], o = h[t + 5], s = Math.hypot(i, a, o) || 1;
		i /= s, a /= s, o /= s, v[r + 3] = i, v[r + 4] = a, v[r + 5] = o, v[r + 6] = h[t + 6] * n, v[r + 7] = h[t + 7] * n;
	}
	let y = new Float32Array(_);
	for (let n = 0; n < c; n++) {
		let r = g[n], i = n * X, a = r * X, o = Math.hypot(e.vertices[i] - v[a], e.vertices[i + 1] - v[a + 1], e.vertices[i + 2] - v[a + 2]), s = t[n] + o;
		s > y[r] && (y[r] = s);
	}
	let b = [];
	for (let t = 0; t < p; t++) {
		let n = g[e.indices[t * 3]], r = g[e.indices[t * 3 + 1]], i = g[e.indices[t * 3 + 2]];
		n !== r && r !== i && n !== i && b.push(n, r, i);
	}
	return {
		vertices: v,
		indices: Uint32Array.from(b),
		bound: y
	};
}
function en(e, t, n) {
	let r = 0;
	for (let i = 0; i < 4; i++) r |= (e >> i & 1) << i * 3, r |= (t >> i & 1) << i * 3 + 1, r |= (n >> i & 1) << i * 3 + 2;
	return r;
}
function tn(e, t = {}) {
	let n = Math.floor(t.clusterSize ?? 64);
	if (!Number.isFinite(n) || n < 8 || n > 256) throw RangeError("Nanite clusterSize must be between 8 and 256.");
	let r = n, i = Math.max(1, Math.min(ct, Math.floor(t.levels ?? 4))), a = Math.max(.1, Math.min(.9, t.ratio ?? .5)), o = e.vertices, s = e.indices;
	if (o.length < 24 || o.length % X !== 0) throw Error("Nanite geometry needs interleaved vertices (8 floats each).");
	if (s.length < 3 || s.length % 3 != 0) throw Error("Nanite geometry needs triangle indices (a multiple of 3).");
	let c = o.length / X;
	for (let e = 0; e < s.length; e++) if (s[e] >= c) throw RangeError("Nanite geometry index is out of range.");
	let l = ut(o), u = s.length / 3, d = [{
		vertices: o,
		indices: s
	}], f = [new Float32Array(c)], p = [0];
	for (let e = 1; e < i; e++) {
		let t = d[e - 1], n = f[e - 1], r = t.indices.length / 3;
		if (r <= 8) break;
		let i = Math.max(4, Math.floor(r * a)), o = null, s = 1e400, c = 2, u = lt;
		for (; c <= u;) {
			let e = Math.floor((c + u) / 2), a = dt(t, n, e, l), d = a.indices.length / 3;
			if (d > 4 && d < r) {
				let e = Math.abs(Math.log(d / i));
				e < s && (o = a, s = e);
			}
			if (d > i) u = e - 1;
			else if (d < i) c = e + 1;
			else break;
		}
		if (!o) break;
		let m = 0;
		for (let e = 0; e < o.bound.length; e++) o.bound[e] > m && (m = o.bound[e]);
		d.push(o), f.push(o.bound), p.push(m);
	}
	let m = [], h = [], g = [], _ = new Uint32Array(d.length);
	for (let e = 0; e < d.length; e++) {
		let t = d[e], n = t.indices.length / 3;
		_[e] = n;
		let i = new Uint32Array(n), a = new Float32Array(n * 3);
		for (let e = 0; e < n; e++) {
			let n = t.indices[e * 3] * X, r = t.indices[e * 3 + 1] * X, o = t.indices[e * 3 + 2] * X, s = (t.vertices[n] + t.vertices[r] + t.vertices[o]) / 3, c = (t.vertices[n + 1] + t.vertices[r + 1] + t.vertices[o + 1]) / 3, u = (t.vertices[n + 2] + t.vertices[r + 2] + t.vertices[o + 2]) / 3;
			a[e * 3] = s, a[e * 3 + 1] = c, a[e * 3 + 2] = u;
			let d = (e, t) => {
				let n = Math.floor(((e - t) / (2 * l.extent) + .5) * 16);
				return n < 0 ? 0 : n >= 16 ? 15 : n;
			};
			i[e] = en(d(s, l.cx), d(c, l.cy), d(u, l.cz));
		}
		let o = Array.from({ length: n }, (e, t) => t);
		o.sort((e, t) => i[e] - i[t] || e - t);
		for (let i = 0; i < n; i += r) {
			let s = Math.min(i + r, n), c = /* @__PURE__ */ new Map(), l = h.length, u = 0, d = 0, f = 0;
			for (let e = i; e < s; e++) {
				let n = o[e];
				u += a[n * 3], d += a[n * 3 + 1], f += a[n * 3 + 2];
				for (let e = 0; e < 3; e++) {
					let r = t.indices[n * 3 + e], i = c.get(r);
					if (i === void 0) {
						i = m.length / X, c.set(r, i);
						let e = r * X;
						for (let n = 0; n < X; n++) m.push(t.vertices[e + n]);
					}
					h.push(i);
				}
			}
			let _ = s - i, v = u / _, y = d / _, b = f / _, x = 0;
			for (let e of c.values()) {
				let t = e * X, n = m[t] - v, r = m[t + 1] - y, i = m[t + 2] - b, a = Math.hypot(n, r, i);
				a > x && (x = a);
			}
			g.push(v, y, b, x, p[e], l, h.length - l, e, 0, 0, 0, 0);
		}
	}
	let v = new ArrayBuffer(g.length * 4), y = new Float32Array(v), b = new Uint32Array(v);
	for (let e = 0; e < g.length; e += it) {
		for (let t = 0; t < 5; t++) y[e + t] = g[e + t];
		for (let t = 5; t < 8; t++) b[e + t] = g[e + t];
	}
	let x = new Float32Array(v), S = /* @__PURE__ */ new Float32Array(8);
	for (let e = 0; e < p.length; e++) S[e] = p[e];
	return {
		vertices: Float32Array.from(m),
		indices: Uint32Array.from(h),
		clusters: x,
		lodErrors: S,
		clusterCount: g.length / it,
		lodCount: d.length,
		clusterSize: r,
		triangles: u,
		lodTriangles: _,
		radius: e.radius
	};
}
var nn = class {
	triangles;
	clusterCount;
	lodCount;
	lodTriangles;
	clusterSize;
	radius;
	visible = !0;
	errorThreshold = 2;
	debugLod = !1;
	disposed = !1;
	queue;
	host;
	cullPipeline;
	drawPipeline;
	shadowPipeline;
	cullCameraBind;
	drawCameraBind;
	shadowCameraBind;
	screenScale;
	scaleX = 1;
	scaleY = 1;
	scaleZ = 1;
	at = [
		0,
		0,
		0
	];
	rot = [
		0,
		0,
		0
	];
	color = [
		1,
		1,
		1,
		1
	];
	lodErrors;
	verticesBuffer;
	indicesBuffer;
	clustersBuffer;
	visibleBuffer;
	argsBuffer;
	paramsBuffer;
	cullBind;
	drawBind;
	paramsData = new ArrayBuffer(ot);
	paramsF32 = new Float32Array(this.paramsData);
	paramsU32 = new Uint32Array(this.paramsData);
	argsReset = /* @__PURE__ */ new Uint32Array(5);
	constructor(e, n, r = {}) {
		let i = tn(t(n), r);
		this.triangles = i.triangles, this.clusterCount = i.clusterCount, this.lodCount = i.lodCount, this.lodTriangles = i.lodTriangles, this.clusterSize = i.clusterSize, this.radius = i.radius, this.lodErrors = i.lodErrors;
		let a = e.device;
		this.queue = a.queue;
		let o = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
		this.verticesBuffer = a.createBuffer({
			label: "nanite-vertices",
			size: i.vertices.byteLength,
			usage: o
		}), this.indicesBuffer = a.createBuffer({
			label: "nanite-indices",
			size: i.indices.byteLength,
			usage: o
		}), this.clustersBuffer = a.createBuffer({
			label: "nanite-clusters",
			size: i.clusterCount * at,
			usage: o
		}), this.visibleBuffer = a.createBuffer({
			label: "nanite-visible",
			size: i.clusterCount * 4,
			usage: o
		}), this.argsBuffer = a.createBuffer({
			label: "nanite-args",
			size: 20,
			usage: o | GPUBufferUsage.INDIRECT
		}), this.paramsBuffer = a.createBuffer({
			label: "nanite-params",
			size: ot,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		});
		let s = a.queue;
		s.writeBuffer(this.verticesBuffer, 0, i.vertices), s.writeBuffer(this.indicesBuffer, 0, i.indices), s.writeBuffer(this.clustersBuffer, 0, i.clusters), this.cullPipeline = e.cullPipeline, this.drawPipeline = e.drawPipeline, this.shadowPipeline = e.shadowPipeline, this.cullCameraBind = e.cullCameraBind, this.drawCameraBind = e.drawCameraBind, this.shadowCameraBind = e.shadowCameraBind, this.screenScale = e.screenScale, this.host = e, this.cullBind = a.createBindGroup({
			layout: e.cullLayout,
			entries: [
				{
					binding: 0,
					resource: { buffer: this.paramsBuffer }
				},
				{
					binding: 1,
					resource: { buffer: this.clustersBuffer }
				},
				{
					binding: 2,
					resource: { buffer: this.visibleBuffer }
				},
				{
					binding: 3,
					resource: { buffer: this.argsBuffer }
				}
			]
		}), this.drawBind = a.createBindGroup({
			layout: e.drawLayout,
			entries: [
				{
					binding: 0,
					resource: { buffer: this.clustersBuffer }
				},
				{
					binding: 1,
					resource: { buffer: this.verticesBuffer }
				},
				{
					binding: 2,
					resource: { buffer: this.indicesBuffer }
				},
				{
					binding: 3,
					resource: { buffer: this.visibleBuffer }
				},
				{
					binding: 4,
					resource: { buffer: this.paramsBuffer }
				}
			]
		}), this.apply(r), this.paramsU32[18] = i.clusterCount, this.paramsU32[19] = i.lodCount;
		for (let e = 0; e < 8; e++) this.paramsF32[20 + e] = this.lodErrors[e];
		this.argsReset[0] = i.clusterSize * 3;
	}
	set(e) {
		this.disposed || this.apply(e);
	}
	simulate(e) {
		if (this.disposed || !this.visible) return;
		let t = this.paramsF32, n = N(this.rot[0], this.rot[1], this.rot[2]);
		P(t, 0, this.at[0], this.at[1], this.at[2], n[0], n[1], n[2], n[3], this.scaleX, this.scaleY, this.scaleZ), t[12] = this.color[0], t[13] = this.color[1], t[14] = this.color[2], t[15] = this.color[3], t[16] = this.screenScale(), t[17] = this.errorThreshold, this.paramsU32[18] = this.clusterCount, this.paramsU32[19] = this.lodCount, t[28] = +!!this.debugLod;
		let r = this.queue;
		r.writeBuffer(this.paramsBuffer, 0, this.paramsData), r.writeBuffer(this.argsBuffer, 0, this.argsReset);
		let i = e.beginComputePass();
		i.setPipeline(this.cullPipeline), i.setBindGroup(0, this.cullCameraBind), i.setBindGroup(1, this.cullBind), i.dispatchWorkgroups(Math.ceil(this.clusterCount / st)), i.end();
	}
	draw(e) {
		return this.disposed || !this.visible ? !1 : (e.setPipeline(this.drawPipeline), e.setBindGroup(0, this.drawCameraBind), e.setBindGroup(1, this.drawBind), e.drawIndirect(this.argsBuffer, 0), !0);
	}
	drawShadow(e) {
		return this.disposed || !this.visible ? !1 : (e.setPipeline(this.shadowPipeline), e.setBindGroup(0, this.shadowCameraBind), e.setBindGroup(1, this.drawBind), e.drawIndirect(this.argsBuffer, 0), !0);
	}
	dispose() {
		this.disposed || (this.disposed = !0, this.visible = !1, this.host.remove(this), this.verticesBuffer.destroy(), this.indicesBuffer.destroy(), this.clustersBuffer.destroy(), this.visibleBuffer.destroy(), this.argsBuffer.destroy(), this.paramsBuffer.destroy());
	}
	apply(e) {
		if (e.color !== void 0 && (this.color = z(e.color)), e.at && (this.at = [
			e.at[0],
			e.at[1],
			e.at[2]
		]), e.rot && (this.rot = [
			e.rot[0],
			e.rot[1],
			e.rot[2]
		]), e.scale !== void 0) {
			if (typeof e.scale == "number") {
				let t = e.scale;
				this.scaleX = t, this.scaleY = t, this.scaleZ = t;
			} else this.scaleX = e.scale[0], this.scaleY = e.scale[1], this.scaleZ = e.scale[2];
		}
		e.errorThreshold !== void 0 && (this.errorThreshold = Math.max(.01, e.errorThreshold)), e.visible !== void 0 && (this.visible = !!e.visible), e.debugLod !== void 0 && (this.debugLod = !!e.debugLod);
	}
}, rn = 64, an = 512, on = 2048, Z = {
	arrayStride: 32,
	attributes: [
		{
			shaderLocation: 0,
			offset: 0,
			format: "float32x3"
		},
		{
			shaderLocation: 1,
			offset: 12,
			format: "float32x3"
		},
		{
			shaderLocation: 2,
			offset: 24,
			format: "float32x2"
		}
	]
}, sn = class {
	device;
	materials;
	postProcessing;
	batches = [];
	white;
	glowTexture;
	vfxList = [];
	naniteList = [];
	drawCalls = 0;
	cpuMs = 0;
	gpuMs = 0;
	gpuCullMs = 0;
	gpuShadowMs = 0;
	gpuMainMs = 0;
	activeBatchCount = 0;
	submittedInstances = 0;
	gpuTimingSupported;
	lightDir = [
		.45,
		1,
		.35
	];
	lightColor = [
		1,
		1,
		1
	];
	lightIntensity = 1;
	ambient = [
		.24,
		.28,
		.36
	];
	shadows = !0;
	shadowExtent = 24;
	gpu;
	queue;
	cullPipeline;
	mainPipeline;
	shadowPipeline;
	vfxSimPipeline;
	vfxPipelines;
	vfxHost;
	naniteHost;
	naniteProjScale = 1 / Math.tan(55 * Math.PI / 360);
	querySet = null;
	queryResolve = null;
	queryRead = null;
	queryBusy = !1;
	gpuSampleCount = 0;
	cameraBuffer;
	cameraData = new Float32Array(an / 4);
	cameraCullBind;
	cameraRenderBind;
	cameraShadowBind;
	cullLayout1;
	renderLayout1;
	shadowLayout1;
	sampler;
	vfxSampler;
	shadowSampler;
	shadowTexture;
	shadowView;
	depthTexture = null;
	sceneColorTexture = null;
	sceneColorView = null;
	depthView = null;
	width = 0;
	height = 0;
	cameraNear = .1;
	cameraFar = 500;
	batchMap = /* @__PURE__ */ new Map();
	meshIds = /* @__PURE__ */ new WeakMap();
	nextMeshId = 1;
	nextTextureId = 1;
	materialIds = /* @__PURE__ */ new WeakMap();
	nextMaterialId = 1;
	argsReset = /* @__PURE__ */ new Uint32Array(5);
	paramsScratch = /* @__PURE__ */ new ArrayBuffer(16);
	paramsU32 = new Uint32Array(this.paramsScratch);
	paramsF32 = new Float32Array(this.paramsScratch);
	constructor(e) {
		this.gpu = e, this.device = e.device, this.gpuTimingSupported = e.timestamps, this.materials = new c(this.device, e.format), this.postProcessing = new u(this.device, e.format), this.queue = e.device.queue;
		let t = e.device, n = t.createTexture({
			size: [
				1,
				1,
				1
			],
			format: "rgba8unorm",
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
		});
		this.queue.writeTexture({ texture: n }, new Uint8Array([
			255,
			255,
			255,
			255
		]), {
			bytesPerRow: 4,
			rowsPerImage: 1
		}, {
			width: 1,
			height: 1
		}), this.white = {
			id: 0,
			gpu: n
		}, this.sampler = t.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			addressModeU: "repeat",
			addressModeV: "repeat"
		});
		let r = /* @__PURE__ */ new Uint8Array(16384);
		for (let e = 0; e < 64; e++) for (let t = 0; t < 64; t++) {
			let n = (t + .5) / 64 * 2 - 1, i = (e + .5) / 64 * 2 - 1, a = Math.max(0, 1 - Math.hypot(n, i)), o = (e * 64 + t) * 4;
			r[o] = 255, r[o + 1] = 255, r[o + 2] = 255, r[o + 3] = Math.round(a * a * 255);
		}
		let i = t.createTexture({
			size: [
				64,
				64,
				1
			],
			format: "rgba8unorm",
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
		});
		this.queue.writeTexture({ texture: i }, r, {
			bytesPerRow: 256,
			rowsPerImage: 64
		}, {
			width: 64,
			height: 64
		}), this.glowTexture = {
			id: 0,
			gpu: i
		}, this.vfxSampler = t.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			addressModeU: "clamp-to-edge",
			addressModeV: "clamp-to-edge"
		}), this.shadowTexture = t.createTexture({
			size: [
				on,
				on,
				1
			],
			format: "depth32float",
			usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
		}), this.shadowView = this.shadowTexture.createView(), this.shadowSampler = t.createSampler({
			compare: "less",
			magFilter: "nearest",
			minFilter: "nearest"
		}), this.cameraBuffer = t.createBuffer({
			size: an,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		});
		let a = t.createShaderModule({
			code: oe,
			label: "cull"
		});
		this.cullPipeline = t.createComputePipeline({
			layout: "auto",
			label: "cull",
			compute: {
				module: a,
				entryPoint: "main"
			}
		});
		let o = t.createShaderModule({
			code: se,
			label: "main"
		});
		this.mainPipeline = t.createRenderPipeline({
			layout: "auto",
			label: "main",
			vertex: {
				module: o,
				entryPoint: "vs",
				buffers: [Z]
			},
			fragment: {
				module: o,
				entryPoint: "fs",
				targets: [{ format: e.format }]
			},
			primitive: {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: {
				format: "depth24plus",
				depthWriteEnabled: !0,
				depthCompare: "less"
			}
		}), this.shadowPipeline = t.createRenderPipeline({
			layout: "auto",
			label: "shadow",
			vertex: {
				module: o,
				entryPoint: "vsShadow",
				buffers: [Z]
			},
			primitive: {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: {
				format: "depth32float",
				depthWriteEnabled: !0,
				depthCompare: "less",
				depthBias: 2,
				depthBiasSlopeScale: 2
			}
		}), this.cullLayout1 = this.cullPipeline.getBindGroupLayout(1), this.renderLayout1 = this.mainPipeline.getBindGroupLayout(1), this.shadowLayout1 = this.shadowPipeline.getBindGroupLayout(1);
		let s = t.createShaderModule({
			code: ce,
			label: "vfx-sim"
		});
		this.vfxSimPipeline = t.createComputePipeline({
			layout: "auto",
			label: "vfx-sim",
			compute: {
				module: s,
				entryPoint: "simulate"
			}
		});
		let l = this.vfxSimPipeline.getBindGroupLayout(0), d = t.createBindGroupLayout({
			label: "vfx-camera",
			entries: [{
				binding: 0,
				visibility: GPUShaderStage.VERTEX,
				buffer: { type: "uniform" }
			}]
		}), f = t.createBindGroupLayout({
			label: "vfx-emitter",
			entries: [
				{
					binding: 0,
					visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
					buffer: { type: "uniform" }
				},
				{
					binding: 1,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 2,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 3,
					visibility: GPUShaderStage.FRAGMENT,
					texture: { sampleType: "float" }
				},
				{
					binding: 4,
					visibility: GPUShaderStage.FRAGMENT,
					sampler: { type: "filtering" }
				}
			]
		}), p = t.createBindGroup({
			layout: d,
			entries: [{
				binding: 0,
				resource: { buffer: this.cameraBuffer }
			}]
		}), m = t.createShaderModule({
			code: le,
			label: "vfx-draw"
		}), h = t.createPipelineLayout({
			label: "vfx",
			bindGroupLayouts: [d, f]
		}), g = (n) => t.createRenderPipeline({
			layout: h,
			label: "vfx",
			vertex: {
				module: m,
				entryPoint: "vsParticles"
			},
			fragment: {
				module: m,
				entryPoint: "fsParticles",
				targets: [{
					format: e.format,
					blend: n
				}]
			},
			primitive: {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: {
				format: "depth24plus",
				depthWriteEnabled: !1,
				depthCompare: "less"
			}
		});
		this.vfxPipelines = {
			add: g({
				color: {
					srcFactor: "one",
					dstFactor: "one",
					operation: "add"
				},
				alpha: {
					srcFactor: "one",
					dstFactor: "one",
					operation: "add"
				}
			}),
			alpha: g({
				color: {
					srcFactor: "one",
					dstFactor: "one-minus-src-alpha",
					operation: "add"
				},
				alpha: {
					srcFactor: "one",
					dstFactor: "one-minus-src-alpha",
					operation: "add"
				}
			})
		};
		let _ = t.createShaderModule({
			code: ue,
			label: "vfx-sort"
		}), v = t.createBindGroupLayout({
			label: "vfx-sort",
			entries: [
				{
					binding: 0,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "uniform" }
				},
				{
					binding: 1,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "uniform" }
				},
				{
					binding: 2,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 3,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				},
				{
					binding: 4,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				},
				{
					binding: 5,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				},
				{
					binding: 6,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				},
				{
					binding: 7,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				}
			]
		}), y = t.createPipelineLayout({
			label: "vfx-sort",
			bindGroupLayouts: [v]
		}), b = (e) => t.createComputePipeline({
			layout: y,
			label: `vfx-${e}`,
			compute: {
				module: _,
				entryPoint: e
			}
		});
		this.vfxHost = {
			device: t,
			simLayout: l,
			emitterLayout: f,
			cameraBind: p,
			cameraBuffer: this.cameraBuffer,
			glowTexture: this.glowTexture,
			vfxSampler: this.vfxSampler,
			simPipeline: this.vfxSimPipeline,
			pipelines: this.vfxPipelines,
			sortLayout: v,
			sortClearPipeline: b("sortClear"),
			sortRangePipeline: b("sortRange"),
			sortCountPipeline: b("sortCount"),
			sortScanPipeline: b("sortScan"),
			sortScatterPipeline: b("sortScatter"),
			sortGatherPipeline: b("sortGather"),
			remove: (e) => {
				let t = this.vfxList.indexOf(e);
				t >= 0 && this.vfxList.splice(t, 1);
			}
		};
		let x = t.createShaderModule({
			code: nt,
			label: "nanite-cull"
		}), S = t.createShaderModule({
			code: rt,
			label: "nanite-draw"
		}), C = t.createBindGroupLayout({
			label: "nanite-cull-camera",
			entries: [{
				binding: 0,
				visibility: GPUShaderStage.COMPUTE,
				buffer: { type: "uniform" }
			}]
		}), w = t.createBindGroupLayout({
			label: "nanite-cull",
			entries: [
				{
					binding: 0,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "uniform" }
				},
				{
					binding: 1,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 2,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				},
				{
					binding: 3,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "storage" }
				}
			]
		}), T = t.createBindGroupLayout({
			label: "nanite-draw-camera",
			entries: [
				{
					binding: 0,
					visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
					buffer: { type: "uniform" }
				},
				{
					binding: 1,
					visibility: GPUShaderStage.FRAGMENT,
					texture: { sampleType: "depth" }
				},
				{
					binding: 2,
					visibility: GPUShaderStage.FRAGMENT,
					sampler: { type: "comparison" }
				}
			]
		}), E = t.createBindGroupLayout({
			label: "nanite-shadow-camera",
			entries: [{
				binding: 0,
				visibility: GPUShaderStage.VERTEX,
				buffer: { type: "uniform" }
			}]
		}), D = t.createBindGroupLayout({
			label: "nanite-draw",
			entries: [
				{
					binding: 0,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 1,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 2,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 3,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "read-only-storage" }
				},
				{
					binding: 4,
					visibility: GPUShaderStage.VERTEX,
					buffer: { type: "uniform" }
				}
			]
		}), ee = t.createComputePipeline({
			layout: t.createPipelineLayout({
				label: "nanite-cull",
				bindGroupLayouts: [C, w]
			}),
			label: "nanite-cull",
			compute: {
				module: x,
				entryPoint: "main"
			}
		}), O = t.createRenderPipeline({
			layout: t.createPipelineLayout({
				label: "nanite-draw",
				bindGroupLayouts: [T, D]
			}),
			label: "nanite-draw",
			vertex: {
				module: S,
				entryPoint: "vs"
			},
			fragment: {
				module: S,
				entryPoint: "fs",
				targets: [{ format: e.format }]
			},
			primitive: {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: {
				format: "depth24plus",
				depthWriteEnabled: !0,
				depthCompare: "less"
			}
		}), k = t.createRenderPipeline({
			layout: t.createPipelineLayout({
				label: "nanite-shadow",
				bindGroupLayouts: [E, D]
			}),
			label: "nanite-shadow",
			vertex: {
				module: S,
				entryPoint: "vsShadow"
			},
			primitive: {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: {
				format: "depth32float",
				depthWriteEnabled: !0,
				depthCompare: "less",
				depthBias: 2,
				depthBiasSlopeScale: 2
			}
		});
		this.naniteHost = {
			device: t,
			cullLayout: w,
			drawLayout: D,
			cullCameraBind: t.createBindGroup({
				layout: C,
				entries: [{
					binding: 0,
					resource: { buffer: this.cameraBuffer }
				}]
			}),
			drawCameraBind: t.createBindGroup({
				layout: T,
				entries: [
					{
						binding: 0,
						resource: { buffer: this.cameraBuffer }
					},
					{
						binding: 1,
						resource: this.shadowView
					},
					{
						binding: 2,
						resource: this.shadowSampler
					}
				]
			}),
			cullPipeline: ee,
			drawPipeline: O,
			shadowPipeline: k,
			shadowCameraBind: t.createBindGroup({
				layout: E,
				entries: [{
					binding: 0,
					resource: { buffer: this.cameraBuffer }
				}]
			}),
			screenScale: () => .5 * Math.max(1, this.height) * this.naniteProjScale,
			remove: (e) => {
				let t = this.naniteList.indexOf(e);
				t >= 0 && this.naniteList.splice(t, 1);
			}
		}, e.timestamps && (this.querySet = t.createQuerySet({
			type: "timestamp",
			count: 6
		}), this.queryResolve = t.createBuffer({
			size: 256,
			usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
		}), this.queryRead = t.createBuffer({
			size: 48,
			usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
		})), this.cameraCullBind = t.createBindGroup({
			layout: this.cullPipeline.getBindGroupLayout(0),
			entries: [{
				binding: 0,
				resource: { buffer: this.cameraBuffer }
			}]
		}), this.cameraRenderBind = t.createBindGroup({
			layout: this.mainPipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: { buffer: this.cameraBuffer }
				},
				{
					binding: 1,
					resource: this.shadowView
				},
				{
					binding: 2,
					resource: this.shadowSampler
				}
			]
		}), this.cameraShadowBind = t.createBindGroup({
			layout: this.shadowPipeline.getBindGroupLayout(0),
			entries: [{
				binding: 0,
				resource: { buffer: this.cameraBuffer }
			}]
		});
	}
	createMaterial(e) {
		return this.materials.create(e);
	}
	createMeshMaterial(e) {
		return this.materials.createMeshMaterial(e, this.mainPipeline.getBindGroupLayout(0), this.renderLayout1, [Z]);
	}
	async configurePostProcessing(e = {}) {
		await this.postProcessing.configure(e), this.sceneColorTexture?.destroy(), this.sceneColorTexture = null, this.sceneColorView = null, this.postProcessing.enabled && this.createSceneColorTarget();
	}
	createSceneColorTarget() {
		this.sceneColorTexture?.destroy(), this.sceneColorTexture = this.device.createTexture({
			size: [
				Math.max(1, this.width),
				Math.max(1, this.height),
				1
			],
			format: this.gpu.format,
			usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
		}), this.sceneColorView = this.sceneColorTexture.createView();
	}
	setLight(e) {
		if (e.direction && (this.lightDir = [
			e.direction[0],
			e.direction[1],
			e.direction[2]
		]), e.color !== void 0) {
			let t = z(e.color);
			this.lightColor = [
				t[0],
				t[1],
				t[2]
			];
		}
		if (e.intensity !== void 0 && (this.lightIntensity = e.intensity), e.ambient !== void 0) {
			let t = z(e.ambient);
			this.ambient = [
				t[0],
				t[1],
				t[2]
			];
		}
		e.shadows !== void 0 && (this.shadows = e.shadows), e.shadowExtent !== void 0 && (this.shadowExtent = Math.max(1, e.shadowExtent));
	}
	resize(e, t) {
		e === this.width && t === this.height && this.depthView || (this.width = e, this.height = t, this.depthTexture?.destroy(), this.depthTexture = this.device.createTexture({
			size: [
				Math.max(1, e),
				Math.max(1, t),
				1
			],
			format: "depth24plus",
			usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
		}), this.depthView = this.depthTexture.createView(), this.postProcessing.enabled && this.createSceneColorTarget());
	}
	createTexture(e) {
		let t = e.width, n = e.height, r = this.device.createTexture({
			size: [
				t,
				n,
				1
			],
			format: "rgba8unorm",
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
		});
		return this.queue.copyExternalImageToTexture({ source: e }, { texture: r }, [t, n]), {
			id: this.nextTextureId++,
			gpu: r
		};
	}
	async loadTexture(e) {
		let t = await fetch(e);
		if (!t.ok) throw Error(`Could not load texture "${e}" (${t.status}).`);
		let n = await createImageBitmap(await t.blob(), { imageOrientation: "flipY" }), r = this.createTexture(n);
		return n.close(), r;
	}
	batchFor(e, n, r) {
		let i = n ?? this.white, a = 0;
		r && (a = this.materialIds.get(r) ?? 0) === 0 && (a = this.nextMaterialId++, this.materialIds.set(r, a));
		let o = this.meshIds.get(e);
		o === void 0 && (o = this.nextMeshId++, this.meshIds.set(e, o));
		let s = `${o}:${i.id}:${a}`, c = this.batchMap.get(s);
		if (c) return c;
		let l = t(e), u = this.device.createBuffer({
			size: l.vertices.byteLength,
			usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
		});
		this.queue.writeBuffer(u, 0, l.vertices);
		let d = this.device.createBuffer({
			size: l.indices.byteLength,
			usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
		});
		this.queue.writeBuffer(d, 0, l.indices);
		let f = {
			idx: this.batches.length,
			key: s,
			mesh: e,
			texture: i,
			material: r ?? null,
			radius: l.radius,
			entities: [],
			vertexBuffer: u,
			indexBuffer: d,
			indexCount: l.indices.length,
			capacity: 0,
			data: /* @__PURE__ */ new Float32Array(),
			instanceBuffer: null,
			visibleBuffer: null,
			argsBuffer: null,
			paramsBuffer: null,
			cullBind: null,
			renderBind: null,
			shadowBind: null,
			activeCount: 0
		};
		return this.batchMap.set(s, f), this.batches.push(f), f;
	}
	reserveBatch(e, t) {
		if (t <= e.capacity) return;
		let n = e.capacity || 32;
		for (; n < t;) n *= 2;
		e.capacity = n, e.data = new Float32Array(n * 16), e.instanceBuffer?.destroy(), e.visibleBuffer?.destroy(), e.argsBuffer?.destroy(), e.paramsBuffer?.destroy();
		let r = this.device;
		e.instanceBuffer = r.createBuffer({
			size: n * rn,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
		}), e.visibleBuffer = r.createBuffer({
			size: n * 4,
			usage: GPUBufferUsage.STORAGE
		}), e.argsBuffer = r.createBuffer({
			size: 20,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST
		}), e.paramsBuffer = r.createBuffer({
			size: 16,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		}), this.argsReset.fill(0), this.argsReset[0] = e.indexCount, this.queue.writeBuffer(e.argsBuffer, 0, this.argsReset), e.cullBind = r.createBindGroup({
			layout: this.cullLayout1,
			entries: [
				{
					binding: 0,
					resource: { buffer: e.paramsBuffer }
				},
				{
					binding: 1,
					resource: { buffer: e.instanceBuffer }
				},
				{
					binding: 2,
					resource: { buffer: e.visibleBuffer }
				},
				{
					binding: 3,
					resource: { buffer: e.argsBuffer }
				}
			]
		}), e.renderBind = r.createBindGroup({
			layout: this.renderLayout1,
			entries: [
				{
					binding: 0,
					resource: { buffer: e.visibleBuffer }
				},
				{
					binding: 1,
					resource: { buffer: e.instanceBuffer }
				},
				{
					binding: 2,
					resource: e.texture.gpu.createView()
				},
				{
					binding: 3,
					resource: this.sampler
				}
			]
		}), e.shadowBind = r.createBindGroup({
			layout: this.shadowLayout1,
			entries: [{
				binding: 0,
				resource: { buffer: e.visibleBuffer }
			}, {
				binding: 1,
				resource: { buffer: e.instanceBuffer }
			}]
		});
	}
	uploadBatch(e, t) {
		e.activeCount = t, t <= 0 || !e.instanceBuffer || !e.paramsBuffer || (this.queue.writeBuffer(e.instanceBuffer, 0, e.data.subarray(0, t * 16)), this.paramsU32[0] = t, this.paramsF32[1] = e.radius, this.paramsU32[2] = 0, this.paramsU32[3] = 0, this.queue.writeBuffer(e.paramsBuffer, 0, this.paramsU32));
	}
	writeCamera(e, t, n, r, i) {
		let a = Math.max(1, this.width) / Math.max(1, this.height);
		this.cameraNear = r, this.cameraFar = i, this.naniteProjScale = 1 / Math.tan(n * .5);
		let o = I(e, t), s = L(F(n, a, r, i), o), c = this.cameraData;
		c.set(s, 0);
		let l = this.lightDir[0], u = this.lightDir[1], d = this.lightDir[2], f = Math.hypot(l, u, d) || 1;
		l /= f, u /= f, d /= f;
		let p = this.shadowExtent, m = p * 2, h = I([
			t[0] + l * m,
			t[1] + u * m,
			t[2] + d * m
		], t, Math.abs(u) > .98 ? [
			0,
			0,
			1
		] : [
			0,
			1,
			0
		]), g = ae(-p, p, -p, p, .1, m * 2);
		c.set(L(g, h), 16), R(s, c.subarray(32, 56)), c[56] = e[0], c[57] = e[1], c[58] = e[2], c[59] = 1, c[60] = l, c[61] = u, c[62] = d, c[63] = 0, c[64] = this.lightColor[0], c[65] = this.lightColor[1], c[66] = this.lightColor[2], c[67] = this.lightIntensity, c[68] = this.ambient[0], c[69] = this.ambient[1], c[70] = this.ambient[2], c[71] = 0, c[72] = +!!this.shadows, c[73] = 0, c[74] = 0, c[75] = 0, c[76] = o[0], c[77] = o[4], c[78] = o[8], c[79] = 0, c[80] = o[1], c[81] = o[5], c[82] = o[9], c[83] = 0, c[84] = -o[2], c[85] = -o[6], c[86] = -o[10], c[87] = 0, this.queue.writeBuffer(this.cameraBuffer, 0, c);
	}
	createVfx(e = {}) {
		let t = new tt(this.vfxHost, e);
		return this.vfxList.push(t), t;
	}
	createNanite(e, t = {}) {
		let n = new nn(this.naniteHost, e, t);
		return this.naniteList.push(n), n;
	}
	get depthTextureResource() {
		return this.depthTexture;
	}
	render(e, t = 1 / 60, n) {
		if (!this.depthView) return 0;
		let r = performance.now(), i = [];
		for (let e of this.batches) e.activeCount > 0 && e.cullBind && e.renderBind && e.shadowBind && i.push(e);
		this.activeBatchCount = i.length, this.submittedInstances = i.reduce((e, t) => e + t.activeCount, 0);
		let a = this.querySet !== null && !this.queryBusy, o = a && i.length > 0, s = o && this.shadows, c = this.device.createCommandEncoder();
		for (let e of this.vfxList) e.simulate(c, t);
		for (let e of this.naniteList) e.simulate(c);
		if (i.length > 0) {
			for (let e of i) this.argsReset[0] = e.indexCount, this.queue.writeBuffer(e.argsBuffer, 0, this.argsReset);
			let e = c.beginComputePass(o ? { timestampWrites: {
				querySet: this.querySet,
				beginningOfPassWriteIndex: 0,
				endOfPassWriteIndex: 1
			} } : void 0);
			e.setPipeline(this.cullPipeline), e.setBindGroup(0, this.cameraCullBind);
			for (let t of i) e.setBindGroup(1, t.cullBind), e.dispatchWorkgroups(Math.ceil(t.activeCount / 64));
			e.end();
		}
		let l = this.shadows ? this.naniteList.filter((e) => e.visible) : [];
		if (this.shadows && (i.length > 0 || l.length > 0)) {
			let e = c.beginRenderPass({
				colorAttachments: [],
				depthStencilAttachment: {
					view: this.shadowView,
					depthClearValue: 1,
					depthLoadOp: "clear",
					depthStoreOp: "store"
				},
				...s ? { timestampWrites: {
					querySet: this.querySet,
					beginningOfPassWriteIndex: 2,
					endOfPassWriteIndex: 3
				} } : {}
			});
			if (i.length > 0) {
				e.setPipeline(this.shadowPipeline), e.setBindGroup(0, this.cameraShadowBind);
				for (let t of i) e.setBindGroup(1, t.shadowBind), e.setVertexBuffer(0, t.vertexBuffer), e.setIndexBuffer(t.indexBuffer, "uint32"), e.drawIndexedIndirect(t.argsBuffer, 0);
			}
			for (let t of l) t.drawShadow(e);
			e.end();
		}
		let u = n ?? this.gpu.context.getCurrentTexture().createView(), d = this.postProcessing.enabled ? this.sceneColorView : u, f = c.beginRenderPass({
			colorAttachments: [{
				view: d,
				clearValue: {
					r: e[0],
					g: e[1],
					b: e[2],
					a: e[3]
				},
				loadOp: "clear",
				storeOp: "store"
			}],
			depthStencilAttachment: {
				view: this.depthView,
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "store"
			},
			...a ? { timestampWrites: {
				querySet: this.querySet,
				beginningOfPassWriteIndex: 4,
				endOfPassWriteIndex: 5
			} } : {}
		}), p = 0;
		if (i.length > 0) {
			let e;
			for (let t of i) t.material ? (e !== t.material && (t.material.bindMeshState(f, this.cameraRenderBind), e = t.material), t.material.bindMeshBatch(f, t.renderBind)) : (e !== null && (f.setPipeline(this.mainPipeline), f.setBindGroup(0, this.cameraRenderBind), e = null), f.setBindGroup(1, t.renderBind)), f.setVertexBuffer(0, t.vertexBuffer), f.setIndexBuffer(t.indexBuffer, "uint32"), f.drawIndexedIndirect(t.argsBuffer, 0), p++;
		}
		for (let e of this.naniteList) e.draw(f) && p++;
		for (let e of this.vfxList) e.draw(f) && p++;
		f.end(), this.postProcessing.enabled && this.postProcessing.encode(c, this.sceneColorView, u, {
			depth: this.depthView,
			near: this.cameraNear,
			far: this.cameraFar,
			width: this.width,
			height: this.height
		}), a && (c.resolveQuerySet(this.querySet, 0, 6, this.queryResolve, 0), c.copyBufferToBuffer(this.queryResolve, 0, this.queryRead, 0, 48)), this.queue.submit([c.finish()]);
		for (let e of this.vfxList) e.afterSubmit();
		if (a) {
			this.queryBusy = !0;
			let e = this.queryRead;
			e.mapAsync(GPUMapMode.READ).then(() => {
				let t = new BigUint64Array(e.getMappedRange()), n = (e, n) => t[n] >= t[e] ? Number(t[n] - t[e]) / 1e6 : 0;
				this.gpuCullMs = o ? n(0, 1) : 0, this.gpuShadowMs = s ? n(2, 3) : 0, this.gpuMainMs = n(4, 5), this.gpuMs = this.gpuCullMs + this.gpuShadowMs + this.gpuMainMs, this.gpuSampleCount++, e.unmap(), this.queryBusy = !1;
			}).catch(() => {
				this.queryBusy = !1;
			});
		}
		return this.drawCalls = p, this.cpuMs = performance.now() - r, p;
	}
	destroy() {
		for (let e of [...this.vfxList]) e.dispose();
		for (let e of [...this.naniteList]) e.dispose();
		for (let e of this.batches) e.vertexBuffer.destroy(), e.indexBuffer.destroy(), e.instanceBuffer?.destroy(), e.visibleBuffer?.destroy(), e.argsBuffer?.destroy(), e.paramsBuffer?.destroy();
		this.batches.length = 0, this.batchMap.clear(), this.depthTexture?.destroy(), this.sceneColorTexture?.destroy(), this.postProcessing.destroy(), this.shadowTexture.destroy(), this.cameraBuffer.destroy(), this.white.gpu.destroy(), this.glowTexture.gpu.destroy(), this.querySet?.destroy(), this.queryResolve?.destroy(), this.queryRead?.destroy();
	}
}, cn = 256;
function Q(e, t, n) {
	let r = n(t);
	return r.set(e.subarray(0, Math.min(e.length, t))), r;
}
var ln = class {
	renderer;
	dirty = !0;
	cap = 0;
	next = 0;
	live = 0;
	free = [];
	px = /* @__PURE__ */ new Float32Array();
	py = /* @__PURE__ */ new Float32Array();
	pz = /* @__PURE__ */ new Float32Array();
	qx = /* @__PURE__ */ new Float32Array();
	qy = /* @__PURE__ */ new Float32Array();
	qz = /* @__PURE__ */ new Float32Array();
	qw = /* @__PURE__ */ new Float32Array();
	sx = /* @__PURE__ */ new Float32Array();
	sy = /* @__PURE__ */ new Float32Array();
	sz = /* @__PURE__ */ new Float32Array();
	cr = /* @__PURE__ */ new Float32Array();
	cg = /* @__PURE__ */ new Float32Array();
	cb = /* @__PURE__ */ new Float32Array();
	ca = /* @__PURE__ */ new Float32Array();
	parent = /* @__PURE__ */ new Int32Array();
	visible = /* @__PURE__ */ new Uint8Array();
	alive = /* @__PURE__ */ new Uint8Array();
	batchId = /* @__PURE__ */ new Int32Array();
	slot = /* @__PURE__ */ new Int32Array();
	wx = /* @__PURE__ */ new Float32Array();
	wy = /* @__PURE__ */ new Float32Array();
	wz = /* @__PURE__ */ new Float32Array();
	wq = /* @__PURE__ */ new Float32Array();
	ws = /* @__PURE__ */ new Float32Array();
	state = /* @__PURE__ */ new Uint8Array();
	constructor(e) {
		this.renderer = e, this.setCapacity(cn);
	}
	get count() {
		return this.live;
	}
	get batches() {
		return this.renderer.batches;
	}
	spawn(e, t = {}) {
		let n, r, i, a;
		if (this.free.length > 0 ? n = this.free.pop() : (n = this.next++) >= this.cap && this.setCapacity(this.cap * 2), this.resetEntity(n), this.alive[n] = 1, this.live++, e && ("mesh" in e ? (r = e.mesh, i = e.color, a = e.texture) : r = e), a === void 0 && t.texture !== void 0 && (a = t.texture), r) {
			let e = this.renderer.batchFor(r, a, t.material ?? void 0);
			this.batchId[n] = e.idx, this.slot[n] = e.entities.length, e.entities.push(n);
		}
		return this.applyOptions(n, t, i), this.dirty = !0, n;
	}
	set(e, t) {
		if (this.alive[e]) {
			if (t.material !== void 0 && this.batchId[e] >= 0) {
				let n = this.renderer.batches[this.batchId[e]], r = t.material ?? void 0;
				if (n.material !== (r ?? null)) {
					let t = this.slot[e], i = n.entities.pop();
					i !== e && (n.entities[t] = i, this.slot[i] = t);
					let a = this.renderer.batchFor(n.mesh, n.texture, r);
					this.batchId[e] = a.idx, this.slot[e] = a.entities.length, a.entities.push(e);
				}
			}
			this.applyOptions(e, t, void 0), this.dirty = !0;
		}
	}
	move(e, t, n, r) {
		this.alive[e] && (this.px[e] += t, this.py[e] += n, this.pz[e] += r, this.dirty = !0);
	}
	turn(e, t, n = 0, r = 0) {
		if (!this.alive[e]) return;
		let i = M(N(n, t, r), [
			this.qx[e],
			this.qy[e],
			this.qz[e],
			this.qw[e]
		]);
		this.qx[e] = i[0], this.qy[e] = i[1], this.qz[e] = i[2], this.qw[e] = i[3], this.dirty = !0;
	}
	positionOf(e) {
		return [
			this.px[e],
			this.py[e],
			this.pz[e]
		];
	}
	worldPositionOf(e) {
		return [
			this.wx[e],
			this.wy[e],
			this.wz[e]
		];
	}
	destroy(e) {
		if (!this.alive[e]) return;
		let t = this.batchId[e];
		if (t >= 0) {
			let n = this.renderer.batches[t], r = this.slot[e], i = n.entities.pop();
			i !== e && (n.entities[r] = i, this.slot[i] = r);
		}
		this.alive[e] = 0, this.live--, this.batchId[e] = -1, this.slot[e] = -1;
		for (let t = 0; t < this.next; t++) this.alive[t] && this.parent[t] === e && (this.parent[t] = -1);
		this.free.push(e), this.dirty = !0;
	}
	clear() {
		for (let e of this.renderer.batches) e.entities.length = 0;
		this.alive.fill(0), this.batchId.fill(-1), this.slot.fill(-1), this.live = 0, this.next = 0, this.free = [], this.dirty = !0;
	}
	sync() {
		if (!this.dirty) return;
		let e = this.next;
		this.state.fill(0, 0, e);
		for (let t = 0; t < e; t++) this.alive[t] && this.resolve(t);
		for (let e of this.renderer.batches) {
			let t = e.entities;
			t.length > 0 && this.renderer.reserveBatch(e, t.length);
			let n = e.data, r = 0;
			for (let e = 0; e < t.length; e++) {
				let i = t[e];
				if (!this.alive[i] || !this.visible[i]) continue;
				let a = r * 16;
				P(n, a, this.wx[i], this.wy[i], this.wz[i], this.wq[i * 4], this.wq[i * 4 + 1], this.wq[i * 4 + 2], this.wq[i * 4 + 3], this.ws[i * 3], this.ws[i * 3 + 1], this.ws[i * 3 + 2]), n[a + 12] = this.cr[i], n[a + 13] = this.cg[i], n[a + 14] = this.cb[i], n[a + 15] = this.ca[i], r++;
			}
			this.renderer.uploadBatch(e, r);
		}
		this.dirty = !1;
	}
	resolve(e) {
		let t = this.state[e];
		if (t === 2) return;
		if (t === 1) this.parent[e] = -1;
		else {
			this.state[e] = 1;
			let t = this.parent[e];
			t >= 0 && t < this.cap && this.alive[t] && this.resolve(t);
		}
		let n = this.px[e], r = this.py[e], i = this.pz[e], a = this.qx[e], o = this.qy[e], s = this.qz[e], c = this.qw[e], l = this.sx[e], u = this.sy[e], d = this.sz[e], f = this.parent[e];
		if (f >= 0 && f < this.cap && this.alive[f] && f !== e) {
			let e = [
				this.wq[f * 4],
				this.wq[f * 4 + 1],
				this.wq[f * 4 + 2],
				this.wq[f * 4 + 3]
			], t = this.ws[f * 3], p = this.ws[f * 3 + 1], m = this.ws[f * 3 + 2], h = ie(e, n * t, r * p, i * m);
			n = this.wx[f] + h[0], r = this.wy[f] + h[1], i = this.wz[f] + h[2];
			let g = M(e, [
				a,
				o,
				s,
				c
			]);
			a = g[0], o = g[1], s = g[2], c = g[3], l *= t, u *= p, d *= m;
		}
		this.wx[e] = n, this.wy[e] = r, this.wz[e] = i, this.wq[e * 4] = a, this.wq[e * 4 + 1] = o, this.wq[e * 4 + 2] = s, this.wq[e * 4 + 3] = c, this.ws[e * 3] = l, this.ws[e * 3 + 1] = u, this.ws[e * 3 + 2] = d, this.state[e] = 2;
	}
	wouldCycle(e, t) {
		let n = t, r = 0;
		for (; n >= 0;) {
			if (n === e) return !0;
			if (n >= this.cap || !this.alive[n]) return !1;
			if (n = this.parent[n], ++r > this.cap) return !0;
		}
		return !1;
	}
	applyOptions(e, t, n) {
		if (t.at && (this.px[e] = t.at[0], this.py[e] = t.at[1], this.pz[e] = t.at[2]), t.rot) {
			let n = N(t.rot[0], t.rot[1], t.rot[2]);
			this.qx[e] = n[0], this.qy[e] = n[1], this.qz[e] = n[2], this.qw[e] = n[3];
		}
		t.scale !== void 0 && (typeof t.scale == "number" ? this.sx[e] = this.sy[e] = this.sz[e] = t.scale : (this.sx[e] = t.scale[0], this.sy[e] = t.scale[1], this.sz[e] = t.scale[2]));
		let r = t.color ?? n;
		if (r !== void 0) {
			let t = z(r);
			this.cr[e] = t[0], this.cg[e] = t[1], this.cb[e] = t[2], this.ca[e] = t[3];
		}
		if (t.visible !== void 0 && (this.visible[e] = +!!t.visible), t.parent !== void 0) {
			let n = t.parent;
			n < 0 ? this.parent[e] = -1 : n < this.cap && n !== e && !this.wouldCycle(e, n) && (this.parent[e] = n);
		}
	}
	resetEntity(e) {
		this.px[e] = 0, this.py[e] = 0, this.pz[e] = 0, this.qx[e] = 0, this.qy[e] = 0, this.qz[e] = 0, this.qw[e] = 1, this.sx[e] = 1, this.sy[e] = 1, this.sz[e] = 1, this.cr[e] = 1, this.cg[e] = 1, this.cb[e] = 1, this.ca[e] = 1, this.parent[e] = -1, this.visible[e] = 1, this.alive[e] = 0, this.batchId[e] = -1, this.slot[e] = -1;
	}
	setCapacity(e) {
		this.cap = e, this.px = Q(this.px, e, (e) => new Float32Array(e)), this.py = Q(this.py, e, (e) => new Float32Array(e)), this.pz = Q(this.pz, e, (e) => new Float32Array(e)), this.qx = Q(this.qx, e, (e) => new Float32Array(e)), this.qy = Q(this.qy, e, (e) => new Float32Array(e)), this.qz = Q(this.qz, e, (e) => new Float32Array(e)), this.qw = Q(this.qw, e, (e) => new Float32Array(e)), this.sx = Q(this.sx, e, (e) => new Float32Array(e)), this.sy = Q(this.sy, e, (e) => new Float32Array(e)), this.sz = Q(this.sz, e, (e) => new Float32Array(e)), this.cr = Q(this.cr, e, (e) => new Float32Array(e)), this.cg = Q(this.cg, e, (e) => new Float32Array(e)), this.cb = Q(this.cb, e, (e) => new Float32Array(e)), this.ca = Q(this.ca, e, (e) => new Float32Array(e)), this.parent = Q(this.parent, e, (e) => new Int32Array(e)), this.visible = Q(this.visible, e, (e) => new Uint8Array(e)), this.alive = Q(this.alive, e, (e) => new Uint8Array(e)), this.batchId = Q(this.batchId, e, (e) => new Int32Array(e)), this.slot = Q(this.slot, e, (e) => new Int32Array(e)), this.wx = Q(this.wx, e, (e) => new Float32Array(e)), this.wy = Q(this.wy, e, (e) => new Float32Array(e)), this.wz = Q(this.wz, e, (e) => new Float32Array(e)), this.wq = Q(this.wq, e * 4, (e) => new Float32Array(e)), this.ws = Q(this.ws, e * 3, (e) => new Float32Array(e)), this.state = Q(this.state, e, (e) => new Uint8Array(e));
	}
}, un = class {
	world;
	rig;
	constructor(e) {
		this.world = e, this.rig = this.makeTopDown(null, {});
	}
	topDown(e = null, t = {}) {
		return this.rig = this.makeTopDown(e, t), this.rig;
	}
	thirdPerson(e = null, t = {}) {
		return this.rig = {
			kind: "thirdPerson",
			target: e,
			yaw: t.yaw ?? 0,
			fov: t.fov ?? 55,
			near: t.near ?? .1,
			far: t.far ?? 600,
			height: t.height ?? 2,
			back: 9,
			distance: t.distance ?? 6,
			pitch: t.pitch ?? .32,
			lookHeight: t.lookHeight ?? 1,
			eye: [
				0,
				0,
				0
			],
			focus: [
				0,
				0,
				0
			],
			targetPos: [
				0,
				0,
				0
			]
		}, this.rig;
	}
	update() {
		let e = this.rig, t = 0, n = 0, r = 0, i = e.target;
		if (typeof i == "number") {
			let e = this.world.worldPositionOf(i);
			t = e[0], n = e[1], r = e[2];
		} else Array.isArray(i) && (t = i[0], n = i[1], r = i[2]);
		e.targetPos = [
			t,
			n,
			r
		];
		let a = Math.sin(e.yaw), o = Math.cos(e.yaw);
		if (e.kind === "topDown") e.eye = [
			t + a * e.back,
			n + e.height,
			r + o * e.back
		], e.focus = [
			t,
			n,
			r
		];
		else {
			let i = e.distance * Math.cos(e.pitch);
			e.eye = [
				t + a * i,
				n + e.height + Math.sin(e.pitch) * e.distance,
				r + o * i
			], e.focus = [
				t,
				n + e.lookHeight,
				r
			];
		}
		return e;
	}
	makeTopDown(e, t) {
		return {
			kind: "topDown",
			target: e,
			yaw: t.yaw ?? 0,
			fov: t.fov ?? 50,
			near: t.near ?? .1,
			far: t.far ?? 600,
			height: t.height ?? 16,
			back: t.back ?? 9,
			distance: 6,
			pitch: 0,
			lookHeight: 1,
			eye: [
				0,
				0,
				0
			],
			focus: [
				0,
				0,
				0
			],
			targetPos: [
				0,
				0,
				0
			]
		};
	}
}, dn = .15, er = 56;
function $(e) {
	return Math.abs(e) < dn ? 0 : (e - Math.sign(e) * dn) / .85;
}
var tr = class {
	move = {
		x: 0,
		y: 0
	};
	look = {
		x: 0,
		y: 0
	};
	wheel = 0;
	pointer = {
		x: 0,
		y: 0,
		down: !1,
		pressed: !1
	};
	gamepad = {
		connected: !1,
		x: 0,
		y: 0,
		lookX: 0,
		lookY: 0,
		a: !1,
		b: !1
	};
	keys = /* @__PURE__ */ new Set();
	pressedKeys = /* @__PURE__ */ new Set();
	joy = {
		x: 0,
		y: 0
	};
	lookAccum = {
		x: 0,
		y: 0
	};
	wheelAccum = 0;
	mouseDown = !1;
	touchJoyId = -1;
	joyOx = 0;
	joyOy = 0;
	touchLookId = -1;
	lookX = 0;
	lookY = 0;
	cleanup = [];
	constructor(e) {
		e.style.touchAction = "none";
		let t = (e, t, n, r) => {
			e.addEventListener(t, n, r), this.cleanup.push(() => e.removeEventListener(t, n, r));
		};
		t(window, "keydown", (e) => {
			let t = e.target;
			(!t || t.tagName !== "INPUT" && t.tagName !== "TEXTAREA" && !t.isContentEditable) && ([
				"Space",
				"ArrowUp",
				"ArrowDown",
				"ArrowLeft",
				"ArrowRight"
			].includes(e.code) && e.preventDefault(), e.repeat || (this.pressedKeys.add(e.code), this.keys.add(e.code)));
		}), t(window, "keyup", (e) => {
			this.keys.delete(e.code);
		}), t(window, "blur", () => {
			this.keys.clear(), this.mouseDown = !1, this.pointer.down = !1, this.joy.x = 0, this.joy.y = 0;
		});
		let n = (t) => {
			let n = e.getBoundingClientRect();
			return [t.clientX - n.left, t.clientY - n.top];
		};
		t(e, "pointerdown", (t) => {
			let [r, i] = n(t);
			this.pointer.x = r, this.pointer.y = i;
			try {
				e.setPointerCapture(t.pointerId);
			} catch {}
			t.pointerType === "touch" ? r < e.getBoundingClientRect().width * .45 ? (this.touchJoyId = t.pointerId, this.joyOx = r, this.joyOy = i) : (this.touchLookId = t.pointerId, this.lookX = r, this.lookY = i) : (this.mouseDown = !0, this.pointer.down = !0, this.pointer.pressed = !0);
		}), t(e, "pointermove", (e) => {
			let [t, r] = n(e);
			this.pointer.x = t, this.pointer.y = r, e.pointerType === "touch" ? e.pointerId === this.touchJoyId ? (this.joy.x = j((t - this.joyOx) / er, -1, 1), this.joy.y = j(-(r - this.joyOy) / er, -1, 1)) : e.pointerId === this.touchLookId && (this.lookAccum.x += (t - this.lookX) * 1.4, this.lookAccum.y += (r - this.lookY) * 1.4, this.lookX = t, this.lookY = r) : this.mouseDown && (this.lookAccum.x += e.movementX, this.lookAccum.y += e.movementY);
		});
		let r = (e) => {
			e.pointerType === "touch" ? e.pointerId === this.touchJoyId ? (this.touchJoyId = -1, this.joy.x = 0, this.joy.y = 0) : e.pointerId === this.touchLookId && (this.touchLookId = -1) : (this.mouseDown = !1, this.pointer.down = !1);
		};
		t(e, "pointerup", r), t(e, "pointercancel", r), t(e, "contextmenu", (e) => e.preventDefault()), t(e, "wheel", (e) => {
			e.preventDefault(), this.wheelAccum += e.deltaY;
		}, { passive: !1 });
	}
	down(e) {
		return this.keys.has(e);
	}
	pressed(e) {
		return this.pressedKeys.has(e);
	}
	axis(e, t) {
		return +!!this.down(t) - !!this.down(e);
	}
	update(e) {
		let t = typeof navigator < "u" && navigator.getGamepads ? navigator.getGamepads() : [], n = t ? Array.from(t).find((e) => e && e.connected) : void 0;
		n ? (this.gamepad.connected = !0, this.gamepad.x = $(n.axes[0] ?? 0), this.gamepad.y = -$(n.axes[1] ?? 0), this.gamepad.lookX = $(n.axes[2] ?? 0), this.gamepad.lookY = $(n.axes[3] ?? 0), this.gamepad.a = !!n.buttons[0]?.pressed, this.gamepad.b = !!n.buttons[1]?.pressed) : (this.gamepad.connected = !1, this.gamepad.x = this.gamepad.y = 0, this.gamepad.lookX = this.gamepad.lookY = 0, this.gamepad.a = this.gamepad.b = !1);
		let r = (this.down("KeyD") || this.down("ArrowRight") ? 1 : 0) - (this.down("KeyA") || this.down("ArrowLeft") ? 1 : 0), i = (this.down("KeyW") || this.down("ArrowUp") ? 1 : 0) - (this.down("KeyS") || this.down("ArrowDown") ? 1 : 0);
		this.move.x = j(r + this.joy.x + this.gamepad.x, -1, 1), this.move.y = j(i + this.joy.y + this.gamepad.y, -1, 1), this.look.x = this.lookAccum.x + this.gamepad.lookX * e * 700, this.look.y = this.lookAccum.y + this.gamepad.lookY * e * 700, this.wheel = this.wheelAccum;
	}
	endStep() {
		this.lookAccum.x = 0, this.lookAccum.y = 0, this.wheelAccum = 0, this.pressedKeys.clear(), this.pointer.pressed = !1;
	}
	dispose() {
		for (let e of this.cleanup) e();
		this.cleanup = [];
	}
}, nr = class {
	fps = 0;
	frameMs = 0;
	objects = 0;
	drawCalls = 0;
	particles = 0;
	gpuMs = 0;
	cpuMs = 0;
	gpuCullMs = 0;
	gpuShadowMs = 0;
	gpuMainMs = 0;
	batches = 0;
	instances = 0;
	el = null;
	frames = 0;
	acc = 0;
	gpuAcc = 0;
	gpuN = 0;
	cpuAcc = 0;
	gpuCullAcc = 0;
	gpuShadowAcc = 0;
	gpuMainAcc = 0;
	visible = !1;
	get shown() {
		return this.visible;
	}
	show() {
		if (!this.el) {
			let e = document.createElement("div");
			e.style.cssText = "position:fixed;top:10px;left:10px;z-index:40;padding:6px 10px;border-radius:6px;font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;color:#e8eef8;background:rgba(10,14,22,0.72);pointer-events:none;white-space:nowrap", e.textContent = "measuring...", document.body.appendChild(e), this.el = e;
		}
		this.el.style.display = "block", this.visible = !0;
	}
	hide() {
		this.el && (this.el.style.display = "none"), this.visible = !1;
	}
	toggle() {
		this.visible ? this.hide() : this.show();
	}
	tick(e, t, n, r = 0, i = 0, a = 0, o = 0, s = 0, c = 0, l = 0, u = 0) {
		if (this.frames++, this.acc += e, this.cpuAcc += a, i > 0 && (this.gpuAcc += i, this.gpuCullAcc += o, this.gpuShadowAcc += s, this.gpuMainAcc += c, this.gpuN++), !(this.acc < .5) && (this.fps = this.frames / this.acc, this.frameMs = this.acc / this.frames * 1e3, this.objects = t, this.drawCalls = n, this.particles = r, this.gpuMs = this.gpuN > 0 ? this.gpuAcc / this.gpuN : 0, this.cpuMs = this.frames > 0 ? this.cpuAcc / this.frames : 0, this.gpuCullMs = this.gpuN > 0 ? this.gpuCullAcc / this.gpuN : 0, this.gpuShadowMs = this.gpuN > 0 ? this.gpuShadowAcc / this.gpuN : 0, this.gpuMainMs = this.gpuN > 0 ? this.gpuMainAcc / this.gpuN : 0, this.batches = l, this.instances = u, this.frames = 0, this.acc = 0, this.gpuAcc = 0, this.gpuN = 0, this.cpuAcc = 0, this.gpuCullAcc = 0, this.gpuShadowAcc = 0, this.gpuMainAcc = 0, this.el)) {
			let e = `${this.fps.toFixed(0)} FPS · ${this.frameMs.toFixed(1)} ms · CPU ${this.cpuMs.toFixed(1)} ms · ${this.objects} objects · ${this.drawCalls} draws`;
			this.batches > 0 && (e += ` · ${this.batches} batches / ${this.instances} instances`), this.particles > 0 && (e += ` · ${this.particles} particles`), this.gpuMs > 0 && (e += ` · GPU ${this.gpuMs.toFixed(2)} ms (cull ${this.gpuCullMs.toFixed(2)} / shadow ${this.gpuShadowMs.toFixed(2)} / main ${this.gpuMainMs.toFixed(2)})`), this.el.textContent = e;
		}
	}
	dispose() {
		this.el?.remove(), this.el = null, this.visible = !1;
	}
}, rr = class {
	update;
	render;
	step;
	raf = 0;
	last = 0;
	acc = 0;
	running = !1;
	uncapped;
	wait;
	channel = null;
	timer = null;
	hidden = !1;
	listening = !1;
	queued = !1;
	busy = !1;
	constructor(e, t, n, r = {}) {
		this.update = e, this.render = t, this.step = n, this.uncapped = r.uncapped ?? !1, this.wait = r.wait;
	}
	get isRunning() {
		return this.running;
	}
	start() {
		this.running || (this.running = !0, this.last = performance.now(), this.acc = 0, this.uncapped ? (typeof document < "u" && !this.listening && (this.hidden = document.hidden, document.addEventListener("visibilitychange", this.onVisibility), this.listening = !0), this.hidden || this.schedule()) : this.raf = requestAnimationFrame(this.frame));
	}
	stop() {
		this.running && (this.running = !1, this.queued = !1, cancelAnimationFrame(this.raf), this.timer !== null && (clearTimeout(this.timer), this.timer = null), this.listening && typeof document < "u" && (document.removeEventListener("visibilitychange", this.onVisibility), this.listening = !1));
	}
	dispose() {
		this.stop(), this.channel &&= (this.channel.port1.onmessage = null, this.channel.port1.close(), this.channel.port2.close(), null), this.queued = !1, this.busy = !1;
	}
	onVisibility = () => {
		if (typeof document > "u") return;
		let e = this.hidden;
		this.hidden = document.hidden, !this.hidden && this.running && (e && (this.last = performance.now(), this.acc = 0), this.busy || this.schedule());
	};
	schedule() {
		this.queued || !this.running || this.hidden || (this.queued = !0, this.channel ? this.channel.port2.postMessage(0) : typeof MessageChannel < "u" ? (this.channel = new MessageChannel(), this.channel.port1.onmessage = () => {
			this.uncappedFrame();
		}, this.channel.port2.postMessage(0)) : this.timer = setTimeout(() => {
			this.timer = null, this.uncappedFrame();
		}, 0));
	}
	async uncappedFrame() {
		if (this.queued = !1, this.running && !this.hidden) {
			if (this.busy = !0, this.advance(performance.now()), this.wait) try {
				await this.wait();
			} catch {
				this.busy = !1, this.running = !1;
				return;
			}
			this.busy = !1, this.running && !this.hidden && this.schedule();
		}
	}
	frame = (e) => {
		this.running && (this.raf = requestAnimationFrame(this.frame), this.advance(e));
	};
	advance(e) {
		let t = (e - this.last) / 1e3;
		this.last = e, t > 0 || (t = 0), t > .25 && (t = .25), this.acc += t;
		let n = 0;
		for (; this.acc >= this.step && n < 8;) this.update(this.step), this.acc -= this.step, n++;
		n === 8 && (this.acc = 0), this.render(t);
	}
}, ir = class {
	canvas;
	world;
	renderer;
	cameras;
	input;
	stats;
	loop;
	updates = [];
	pixelRatio;
	ownsCanvas;
	modelCache = /* @__PURE__ */ new Map();
	clear = [
		.05,
		.065,
		.09,
		1
	];
	time = 0;
	lastGpuSampleCount = 0;
	disposed = !1;
	cssW = 0;
	cssH = 0;
	lastAttrW = 0;
	lastAttrH = 0;
	cssLocked = !1;
	constructor(e, t, n = {}, r = !1) {
		this.canvas = t, this.ownsCanvas = r, this.renderer = new sn(e), this.world = new ln(this.renderer), this.cameras = new un(this.world), n.fov !== void 0 && (this.cameras.rig.fov = n.fov), n.background !== void 0 && this.background(n.background), this.input = new tr(t), this.stats = new nr(), this.pixelRatio = n.pixelRatio ?? Math.min(globalThis.devicePixelRatio || 1, 2), this.loop = new rr((e) => this.update(e), (e) => this.frame(e), n.fixedStep ?? 1 / 60, {
			uncapped: n.uncapped ?? !1,
			wait: () => this.renderer.device.queue.onSubmittedWorkDone()
		});
	}
	get isRunning() {
		return this.loop.isRunning;
	}
	onUpdate(e) {
		return this.updates.push(e), () => {
			let t = this.updates.indexOf(e);
			t >= 0 && this.updates.splice(t, 1);
		};
	}
	background(e) {
		this.clear = z(e);
	}
	light(e) {
		this.renderer.setLight(e);
	}
	createTexture(e) {
		return this.renderer.createTexture(e);
	}
	loadTexture(e) {
		return this.renderer.loadTexture(e);
	}
	vfx(e = {}) {
		return this.renderer.createVfx(e);
	}
	nanite(e, t = {}) {
		return this.renderer.createNanite(e, t);
	}
	loadModel(e) {
		let t = this.modelCache.get(e);
		return t || (t = s(e).then((t) => a(t, `gltf:${e}`, (e) => this.renderer.createTexture(e))), this.modelCache.set(e, t)), t;
	}
	start() {
		this.loop.start();
	}
	stop() {
		this.loop.stop();
	}
	dispose() {
		this.disposed || (this.disposed = !0, this.loop.dispose(), this.input.dispose(), this.stats.dispose(), this.renderer.destroy(), this.renderer.device.destroy(), this.ownsCanvas && this.canvas.remove());
	}
	update(e) {
		this.time += e, this.input.update(e);
		for (let t of [...this.updates]) t(e, this.time);
		this.input.endStep();
	}
	frame(e) {
		this.resize(), this.world.sync();
		let t = this.cameras.update();
		this.renderer.writeCamera(t.eye, t.focus, t.fov * Math.PI / 180, t.near, t.far), this.renderer.render(this.clear, e);
		let n = 0;
		for (let e of this.renderer.vfxList) n += e.live;
		let r = this.renderer.gpuSampleCount !== this.lastGpuSampleCount;
		r && (this.lastGpuSampleCount = this.renderer.gpuSampleCount), this.stats.tick(e, this.world.count, this.renderer.drawCalls, n, r ? this.renderer.gpuMs : 0, this.renderer.cpuMs, r ? this.renderer.gpuCullMs : 0, r ? this.renderer.gpuShadowMs : 0, r ? this.renderer.gpuMainMs : 0, this.renderer.activeBatchCount, this.renderer.submittedInstances);
	}
	resize() {
		let e = this.canvas.getBoundingClientRect(), t = e.width, n = e.height;
		!this.cssLocked && this.lastAttrW > 0 && this.cssW > 0 && Math.abs(t - this.lastAttrW) < 1 && Math.abs(n - this.lastAttrH) < 1 && (Math.abs(t - this.cssW) >= 1 || Math.abs(n - this.cssH) >= 1) && (this.cssLocked = !0, this.canvas.style.width = `${this.cssW}px`, this.canvas.style.height = `${this.cssH}px`, t = this.cssW, n = this.cssH), t > 0 && n > 0 && (this.cssW = t, this.cssH = n);
		let r = this.pixelRatio, i = Math.max(1, Math.round((t || this.canvas.width || 640) * r)), a = Math.max(1, Math.round((n || this.canvas.height || 360) * r));
		(this.canvas.width !== i || this.canvas.height !== a) && (this.canvas.width = i, this.canvas.height = a), this.lastAttrW = i, this.lastAttrH = a, this.renderer.resize(i, a);
	}
};
async function ar(e = {}) {
	let t, n = !1;
	if (e.canvas instanceof HTMLCanvasElement) t = e.canvas;
	else if (typeof e.canvas == "string") {
		let n = document.querySelector(e.canvas);
		if (!(n instanceof HTMLCanvasElement)) throw Error(`Canvas not found: ${e.canvas}`);
		t = n;
	} else t = document.createElement("canvas"), t.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;display:block;", document.body.appendChild(t), n = !0;
	return new ir(await ne(t), t, e, n);
}
export { u as AutomaticPostProcessing, un as Cameras, E as CompiledRenderGraph, n as Cube, ir as Game, c as MaterialSystem, nn as Nanite, e as Plane, D as RenderGraph, p as ShaderCompilationError, l as ShaderMaterial, i as Sphere, tt as Vfx, d as WGSL_AUTOMATIC_DEPTH_OF_FIELD, f as WGSL_AUTOMATIC_POST_PROCESSING, y as WGSL_BLOOM_COMPOSITE, b as WGSL_BLOOM_THRESHOLD, x as WGSL_DEPTH_OF_FIELD, ee as WGSL_ENVIRONMENT_PREFILTER, O as WGSL_EQUIRECT_TO_CUBE, S as WGSL_GAUSSIAN_BLUR, m as WGSL_MESH_MATERIAL, h as WGSL_PBR_MESH, C as WGSL_SCREEN_SPACE, A as WebGPUUnsupportedError, ln as World, tn as buildNaniteMesh, j as clamp, g as compileWGSL, w as createComputePass, k as createEnvironmentMap, T as createFullscreenPass, ar as createGame, o as createMesh, v as createPbrMeshMaterial, R as frustumPlanes, te as hasWebGPU, s as loadGLTF, I as mat4LookAt, L as mat4Multiply, ae as mat4Ortho, F as mat4Perspective, _ as normalizeWGSLSource, r as parseGLTF, N as quatFromEuler, M as quatMul, ie as quatRotate, re as showErrorScreen, a as toModel };

//# sourceMappingURL=index.js.map