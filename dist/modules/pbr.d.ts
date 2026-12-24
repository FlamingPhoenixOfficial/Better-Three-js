import type { Renderer } from '../render/renderer';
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
/** Create a physically based metallic/roughness material for normal world entities. */
export declare function createPbrMeshMaterial(renderer: Pick<Renderer, 'createMeshMaterial' | 'device' | 'white'>, options: PbrMaterialOptions): Promise<MeshShaderMaterial>;
