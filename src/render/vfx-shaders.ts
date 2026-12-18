// WGSL for the GPU particle system (VFX):
// - VFX_SIM_WGSL: compute shader that moves particles, respawns dead ones up to a
//   per-frame budget, and builds the visible index list + indirect draw args.
// - VFX_DRAW_WGSL: billboard sprites drawn with one indirect call per emitter.

import { CAMERA_STRUCT } from './shaders';

const EMITTER_STRUCT = /* wgsl */ `
struct Emitter {
  originSpread: vec4f,
  velocity: vec4f,
  gravityDrag: vec4f,
  lifeSize: vec4f,
  colorA: vec4f,
  colorB: vec4f,
  timing: vec4f,
  counts: vec4<u32>,
};
`;

const PARTICLE_STRUCT = /* wgsl */ `
struct Particle {
  posLife: vec4f,
  velMax: vec4f,
  misc: vec4f,
};
`;

export const VFX_SIM_WGSL = /* wgsl */ `
${EMITTER_STRUCT}
${PARTICLE_STRUCT}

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
    vel = vel * clamp(1.0 - e.gravityDrag.w * dt, 0.0, 1.0);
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
  let velDir = dir3(unit(seed + 2u), unit(seed + 3u));
  let radius = pow(unit(seed + 4u), 0.3333333) * e.originSpread.w;
  let pos = e.originSpread.xyz + spawnDir * radius;
  let vel = e.velocity.xyz + velDir * (e.velocity.w * unit(seed + 5u));
  let lifeNew = mix(e.lifeSize.x, e.lifeSize.y, unit(seed + 6u));
  let sizeMul = 0.65 + 0.7 * unit(seed + 7u);
  p.posLife = vec4f(pos, lifeNew);
  p.velMax = vec4f(vel, lifeNew);
  p.misc = vec4f(sizeMul, unit(seed + 8u), 0.0, 0.0);
  particles[i] = p;
  let outSlot = atomicAdd(&args[1], 1u);
  visible[outSlot] = i;
}
`;

export const VFX_DRAW_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${EMITTER_STRUCT}
${PARTICLE_STRUCT}

@group(0) @binding(0) var<uniform> cam: Camera;
@group(1) @binding(0) var<uniform> e: Emitter;
@group(1) @binding(1) var<storage, read> particles: array<Particle>;
@group(1) @binding(2) var<storage, read> visible: array<u32>;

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
  let c = corners[vi];
  let p = particles[visible[ii]];
  let maxLife = max(p.velMax.w, 0.0001);
  let t = clamp(1.0 - p.posLife.w / maxLife, 0.0, 1.0);
  let half = mix(e.lifeSize.z, e.lifeSize.w, t) * p.misc.x * 0.5;
  let world = p.posLife.xyz + (cam.camRight.xyz * c.x + cam.camUp.xyz * c.y) * half;
  let col = mix(e.colorA, e.colorB, t);
  let fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.75, 1.0, t));
  let alpha = col.a * fade;
  var out: POut;
  out.pos = cam.viewProj * vec4f(world, 1.0);
  out.uv = c;
  out.color = vec4f(col.rgb * (alpha * e.timing.y), alpha);
  return out;
}

@fragment
fn fsParticles(in: POut) -> @location(0) vec4f {
  let d = length(in.uv);
  let f = max(0.0, 1.0 - d);
  return in.color * (f * f);
}
`;
