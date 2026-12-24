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
  motion: vec4f,
  spawn: vec4f,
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
`;

export const VFX_DRAW_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${EMITTER_STRUCT}
${PARTICLE_STRUCT}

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
`;

// Depth sort for alpha-blended particles: a bucket sort over the visible list,
// far to near. 2048 depth buckets cover the current min..max depth range.
// sortClear resets the buckets and range, sortRange finds min/max depth,
// sortCount fills the histogram, sortScan turns counts into offsets (far buckets
// first), sortScatter writes the sorted indices, and sortGather copies them back
// into the visible list. Particles in the same bucket keep an arbitrary order.
export const VFX_SORT_WGSL = /* wgsl */ `
${CAMERA_STRUCT}
${EMITTER_STRUCT}
${PARTICLE_STRUCT}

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
`;
