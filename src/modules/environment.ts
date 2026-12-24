/**
 * Equirectangular HDR environment baking for the metallic/roughness renderer.
 *
 * The bake converts a 2:1 lat-long source into a six-layer cube texture and
 * generates GGX-prefiltered mip levels. The resulting cube view can be passed
 * directly to createPbrMeshMaterial(). Input textures and samplers remain owned
 * by the caller; the returned EnvironmentMap owns its output texture.
 */

export interface EnvironmentMapOptions {
  /** Base cube-face size in texels. Defaults to half the source image height. */
  size?: number;
  /** Number of prefiltered mip levels. Defaults to the complete mip chain. */
  mipLevelCount?: number;
  /** GGX integration samples per output texel. Defaults to 64. */
  sampleCount?: number;
  /** Label used for GPU debugging. */
  label?: string;
}

export interface EnvironmentMap {
  readonly texture: GPUTexture;
  /** Cube view spanning all prefiltered mip levels. */
  readonly view: GPUTextureView;
  readonly sampler: GPUSampler;
  readonly size: number;
  readonly mipLevelCount: number;
  destroy(): void;
}

const EQUIRECT_TO_CUBE_WGSL = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;

fn faceDirection(face: u32, uv: vec2f) -> vec3f {
  let p = uv * 2.0 - vec2f(1.0);
  switch face {
    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }
    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }
    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }
    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }
    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }
    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }
  }
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(outputTexture);
  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }
  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);
  let direction = faceDirection(gid.z, uv);
  let longitude = atan2(direction.z, direction.x);
  let latitude = acos(clamp(direction.y, -1.0, 1.0));
  let sampleUv = vec2f(longitude / 6.28318530718 + 0.5, latitude / 3.14159265359);
  let color = textureSampleLevel(sourceTexture, sourceSampler, sampleUv, 0.0);
  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(color.rgb, 1.0));
}
`;

const PREFILTER_GGX_WGSL = /* wgsl */ `
const PI: f32 = 3.14159265359;
@group(0) @binding(0) var sourceCube: texture_cube<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;
struct Params { roughness: f32, sampleCount: u32, sourceResolution: f32, pad: f32 };
@group(0) @binding(3) var<uniform> params: Params;

fn faceDirection(face: u32, uv: vec2f) -> vec3f {
  let p = uv * 2.0 - vec2f(1.0);
  switch face {
    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }
    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }
    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }
    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }
    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }
    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }
  }
}
fn radicalInverse(bitsInput: u32) -> f32 {
  var bits = bitsInput;
  bits = (bits << 16u) | (bits >> 16u);
  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
  return f32(bits) * 2.3283064365386963e-10;
}
fn importanceSampleGGX(xi: vec2f, n: vec3f, roughness: f32) -> vec3f {
  let a = max(roughness * roughness, 0.001);
  let phi = 2.0 * PI * xi.x;
  let cosTheta = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
  let sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));
  let hLocal = vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);
  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(n.z) > 0.999);
  let tangent = normalize(cross(up, n));
  let bitangent = cross(n, tangent);
  return normalize(tangent * hLocal.x + bitangent * hLocal.y + n * hLocal.z);
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(outputTexture);
  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }
  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);
  let n = faceDirection(gid.z, uv);
  let v = n;
  var sum = vec3f(0.0);
  var totalWeight = 0.0;
  for (var i = 0u; i < params.sampleCount; i = i + 1u) {
    let xi = vec2f(f32(i) / f32(params.sampleCount), radicalInverse(i));
    let h = importanceSampleGGX(xi, n, params.roughness);
    let l = normalize(2.0 * dot(v, h) * h - v);
    let nDotL = max(dot(n, l), 0.0);
    if (nDotL > 0.0) {
      let d = max(dot(n, h), 0.0001);
      let a = max(params.roughness * params.roughness, 0.001);
      let a2 = a * a;
      let denom = d * d * (a2 - 1.0) + 1.0;
      let distribution = a2 / max(PI * denom * denom, 0.000001);
      let pdf = max(distribution * d / max(4.0 * dot(v, h), 0.0001), 0.0001);
      let texelSolidAngle = 4.0 * PI / (6.0 * params.sourceResolution * params.sourceResolution);
      let sampleSolidAngle = 1.0 / (f32(params.sampleCount) * pdf);
      let mip = select(0.0, 0.5 * log2(sampleSolidAngle / texelSolidAngle), params.roughness > 0.001);
      sum += textureSampleLevel(sourceCube, sourceSampler, l, max(mip, 0.0)).rgb * nDotL;
      totalWeight += nDotL;
    }
  }
  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(sum / max(totalWeight, 0.0001), 1.0));
}
`;

function validateOptions(source: GPUTextureView, options: EnvironmentMapOptions): {
  size: number; mipLevelCount: number; sampleCount: number;
} {
  if (!source) throw new TypeError('An equirectangular source texture view is required.');
  const size = options.size ?? 256;
  const maxMipLevelCount = Math.floor(Math.log2(size)) + 1;
  const mipLevelCount = options.mipLevelCount ?? maxMipLevelCount;
  const sampleCount = options.sampleCount ?? 64;
  if (!Number.isInteger(size) || size < 4 || (size & (size - 1)) !== 0) {
    throw new RangeError('Environment cube size must be a power of two of at least 4.');
  }
  if (!Number.isInteger(mipLevelCount) || mipLevelCount < 1 || mipLevelCount > maxMipLevelCount) {
    throw new RangeError(`Environment mipLevelCount must be between 1 and ${maxMipLevelCount}.`);
  }
  if (!Number.isInteger(sampleCount) || sampleCount < 16 || sampleCount > 1024) {
    throw new RangeError('Environment sampleCount must be an integer between 16 and 1024.');
  }
  return { size, mipLevelCount, sampleCount };
}

/**
 * Bake a lat-long environment into a cube map and GGX-prefiltered roughness mips.
 * The caller supplies a sampleable 2D equirectangular view and filtering sampler.
 */
export async function createEnvironmentMap(
  device: GPUDevice,
  source: GPUTextureView,
  sourceSampler: GPUSampler,
  options: EnvironmentMapOptions = {},
): Promise<EnvironmentMap> {
  if (!device || !sourceSampler) throw new TypeError('A GPU device and source sampler are required.');
  const { size, mipLevelCount, sampleCount } = validateOptions(source, options);
  const label = options.label ?? 'b3-environment';
  const texture = device.createTexture({
    label,
    size: [size, size, 6],
    dimension: '2d',
    format: 'rgba16float',
    mipLevelCount,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });

  try {
    const conversionModule = device.createShaderModule({ label: `${label}-equirect-to-cube`, code: EQUIRECT_TO_CUBE_WGSL });
    const conversionPipeline = await device.createComputePipelineAsync({
      label: `${label}-equirect-to-cube`,
      layout: 'auto',
      compute: { module: conversionModule, entryPoint: 'main' },
    });
    const baseOutput = texture.createView({
      dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1,
      baseArrayLayer: 0, arrayLayerCount: 6,
    });
    const conversionBind = device.createBindGroup({
      layout: conversionPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: source },
        { binding: 1, resource: sourceSampler },
        { binding: 2, resource: baseOutput },
      ],
    });

    const encoder = device.createCommandEncoder({ label: `${label}-bake` });
    const convert = encoder.beginComputePass({ label: 'equirectangular-to-cube' });
    convert.setPipeline(conversionPipeline);
    convert.setBindGroup(0, conversionBind);
    convert.dispatchWorkgroups(Math.ceil(size / 8), Math.ceil(size / 8), 6);
    convert.end();

    if (mipLevelCount > 1) {
      const prefilterModule = device.createShaderModule({ label: `${label}-ggx-prefilter`, code: PREFILTER_GGX_WGSL });
      const prefilterPipeline = await device.createComputePipelineAsync({
        label: `${label}-ggx-prefilter`,
        layout: 'auto',
        compute: { module: prefilterModule, entryPoint: 'main' },
      });
      const sampler = device.createSampler({
        label: `${label}-prefilter-sampler`,
        magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
        addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
      });
      const params = device.createBuffer({
        label: `${label}-prefilter-params`,
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      for (let mip = 1; mip < mipLevelCount; mip++) {
        const mipSize = Math.max(1, size >> mip);
        const roughness = mip / Math.max(1, mipLevelCount - 1);
        const values = new ArrayBuffer(16);
        const f32 = new Float32Array(values);
        const u32 = new Uint32Array(values);
        f32[0] = roughness;
        u32[1] = sampleCount;
        f32[2] = size;
        device.queue.writeBuffer(params, 0, values);
        const sourceMip = texture.createView({
          dimension: 'cube', baseMipLevel: mip - 1, mipLevelCount: 1,
          baseArrayLayer: 0, arrayLayerCount: 6,
        });
        const outputMip = texture.createView({
          dimension: '2d-array', baseMipLevel: mip, mipLevelCount: 1,
          baseArrayLayer: 0, arrayLayerCount: 6,
        });
        const bind = device.createBindGroup({
          layout: prefilterPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: sourceMip },
            { binding: 1, resource: sampler },
            { binding: 2, resource: outputMip },
            { binding: 3, resource: { buffer: params } },
          ],
        });
        const pass = encoder.beginComputePass({ label: `ggx-prefilter-mip-${mip}` });
        pass.setPipeline(prefilterPipeline);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(Math.ceil(mipSize / 8), Math.ceil(mipSize / 8), 6);
        pass.end();
      }
      // The sampler is retained by the environment for PBR sampling.
      const view = texture.createView({ dimension: 'cube', baseMipLevel: 0, mipLevelCount, baseArrayLayer: 0, arrayLayerCount: 6 });
      device.queue.submit([encoder.finish()]);
      return {
        texture, view,
        sampler: device.createSampler({
          label: `${label}-sampler`,
          magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
          addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
        }),
        size, mipLevelCount,
        destroy() { texture.destroy(); params.destroy(); },
      };
    }

    device.queue.submit([encoder.finish()]);
    const view = texture.createView({ dimension: 'cube', baseMipLevel: 0, mipLevelCount, baseArrayLayer: 0, arrayLayerCount: 6 });
    return {
      texture, view,
      sampler: device.createSampler({
        label: `${label}-sampler`,
        magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
        addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
      }),
      size, mipLevelCount,
      destroy() { texture.destroy(); },
    };
  } catch (error) {
    texture.destroy();
    throw error;
  }
}

/** WGSL sources are exported for offline shader validation and custom bake pipelines. */
export const WGSL_EQUIRECT_TO_CUBE = EQUIRECT_TO_CUBE_WGSL;
export const WGSL_ENVIRONMENT_PREFILTER = PREFILTER_GGX_WGSL;
