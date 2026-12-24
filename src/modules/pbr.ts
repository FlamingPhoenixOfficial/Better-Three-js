import type { Renderer } from '../render/renderer';
import { WGSL_PBR_MESH } from './shaders';
import type { MeshShaderMaterial } from './materials';

export interface PbrMaterialOptions {
  /** Linear RGBA base color. */
  baseColor?: readonly [number, number, number, number];
  /** 0 = dielectric, 1 = metal. */
  metallic?: number;
  /** Perceptual roughness in [0.045, 1]. */
  roughness?: number;
  /** Scale for environment-map diffuse and specular lighting. */
  environmentIntensity?: number;
  /** Exposure applied before ACES tone mapping. */
  exposure?: number;
  /** Prefiltered cube texture view with mip levels for roughness-based sampling. */
  environment: GPUTextureView;
  /** Filtering sampler compatible with the environment cube texture. */
  environmentSampler: GPUSampler;
  /** Optional glTF-style metallic (B) / roughness (G) texture. */
  metallicRoughnessMap?: GPUTextureView;
  /** Optional tangent-space normal map. */
  normalMap?: GPUTextureView;
  /** Optional ambient-occlusion map (R channel). */
  occlusionMap?: GPUTextureView;
  /** Optional emissive color map. */
  emissiveMap?: GPUTextureView;
  /** Linear emissive multiplier. */
  emissiveFactor?: readonly [number, number, number];
  label?: string;
}

function validateParams(options: PbrMaterialOptions): void {
  const base = options.baseColor ?? [1, 1, 1, 1];
  if (base.length !== 4 || base.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('PBR baseColor must contain four finite, non-negative components.');
  }
  const metallic = options.metallic ?? 0;
  const roughness = options.roughness ?? 0.5;
  const environmentIntensity = options.environmentIntensity ?? 1;
  const exposure = options.exposure ?? 1;
  const emissive = options.emissiveFactor ?? [0, 0, 0];
  if (!Number.isFinite(metallic) || metallic < 0 || metallic > 1) {
    throw new RangeError('PBR metallic must be between 0 and 1.');
  }
  if (!Number.isFinite(roughness) || roughness < 0.045 || roughness > 1) {
    throw new RangeError('PBR roughness must be between 0.045 and 1.');
  }
  if (!Number.isFinite(environmentIntensity) || environmentIntensity < 0) {
    throw new RangeError('PBR environmentIntensity must be finite and non-negative.');
  }
  if (!Number.isFinite(exposure) || exposure <= 0) {
    throw new RangeError('PBR exposure must be finite and greater than zero.');
  }
  if (emissive.length !== 3 || emissive.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('PBR emissiveFactor must contain three finite, non-negative components.');
  }
  if (!options.environment || !options.environmentSampler) {
    throw new TypeError('PBR materials require an environment cube view and filtering sampler.');
  }
}

/** Create a physically based metallic/roughness material for normal world entities. */
export async function createPbrMeshMaterial(
  renderer: Pick<Renderer, 'createMeshMaterial' | 'device' | 'white'>,
  options: PbrMaterialOptions,
): Promise<MeshShaderMaterial> {
  validateParams(options);
  const baseColor = options.baseColor ?? [1, 1, 1, 1];
  const emissive = options.emissiveFactor ?? [0, 0, 0];
  const material = await renderer.createMeshMaterial({
    label: options.label ?? 'b3-pbr-material',
    code: WGSL_PBR_MESH,
    uniformSize: 64,
    textures: [{
      binding: 1,
      view: options.environment,
      viewDimension: 'cube',
      sampleType: 'float',
    }, {
      binding: 3, view: options.metallicRoughnessMap ?? renderer.white.gpu.createView(),
      viewDimension: '2d', sampleType: 'float',
    }, {
      binding: 4, view: options.normalMap ?? renderer.white.gpu.createView(),
      viewDimension: '2d', sampleType: 'float',
    }, {
      binding: 5, view: options.occlusionMap ?? renderer.white.gpu.createView(),
      viewDimension: '2d', sampleType: 'float',
    }, {
      binding: 6, view: options.emissiveMap ?? renderer.white.gpu.createView(),
      viewDimension: '2d', sampleType: 'float',
    }],
    samplers: [
      { binding: 2, sampler: options.environmentSampler, type: 'filtering' },
      { binding: 7, sampler: renderer.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }), type: 'filtering' },
    ],
  });
  material.setUniforms(new Float32Array([
    baseColor[0], baseColor[1], baseColor[2], baseColor[3],
    options.metallic ?? 0,
    options.roughness ?? 0.5,
    options.environmentIntensity ?? 1,
    options.exposure ?? 1,
    options.metallicRoughnessMap ? 1 : 0,
    options.normalMap ? 1 : 0,
    options.occlusionMap ? 1 : 0,
    options.emissiveMap ? 1 : 0,
    emissive[0], emissive[1], emissive[2], 0,
  ]));
  return material;
}
