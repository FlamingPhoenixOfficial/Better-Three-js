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
/**
 * Bake a lat-long environment into a cube map and GGX-prefiltered roughness mips.
 * The caller supplies a sampleable 2D equirectangular view and filtering sampler.
 */
export declare function createEnvironmentMap(device: GPUDevice, source: GPUTextureView, sourceSampler: GPUSampler, options?: EnvironmentMapOptions): Promise<EnvironmentMap>;
/** WGSL sources are exported for offline shader validation and custom bake pipelines. */
export declare const WGSL_EQUIRECT_TO_CUBE = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;\n\nfn faceDirection(face: u32, uv: vec2f) -> vec3f {\n  let p = uv * 2.0 - vec2f(1.0);\n  switch face {\n    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }\n    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }\n    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }\n    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }\n    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }\n    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }\n  }\n}\n\n@compute @workgroup_size(8, 8, 1)\nfn main(@builtin(global_invocation_id) gid: vec3u) {\n  let size = textureDimensions(outputTexture);\n  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }\n  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);\n  let direction = faceDirection(gid.z, uv);\n  let longitude = atan2(direction.z, direction.x);\n  let latitude = acos(clamp(direction.y, -1.0, 1.0));\n  let sampleUv = vec2f(longitude / 6.28318530718 + 0.5, latitude / 3.14159265359);\n  let color = textureSampleLevel(sourceTexture, sourceSampler, sampleUv, 0.0);\n  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(color.rgb, 1.0));\n}\n";
export declare const WGSL_ENVIRONMENT_PREFILTER = "\nconst PI: f32 = 3.14159265359;\n@group(0) @binding(0) var sourceCube: texture_cube<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;\nstruct Params { roughness: f32, sampleCount: u32, sourceResolution: f32, pad: f32 };\n@group(0) @binding(3) var<uniform> params: Params;\n\nfn faceDirection(face: u32, uv: vec2f) -> vec3f {\n  let p = uv * 2.0 - vec2f(1.0);\n  switch face {\n    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }\n    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }\n    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }\n    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }\n    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }\n    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }\n  }\n}\nfn radicalInverse(bitsInput: u32) -> f32 {\n  var bits = bitsInput;\n  bits = (bits << 16u) | (bits >> 16u);\n  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);\n  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);\n  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);\n  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);\n  return f32(bits) * 2.3283064365386963e-10;\n}\nfn importanceSampleGGX(xi: vec2f, n: vec3f, roughness: f32) -> vec3f {\n  let a = max(roughness * roughness, 0.001);\n  let phi = 2.0 * PI * xi.x;\n  let cosTheta = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));\n  let sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));\n  let hLocal = vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);\n  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(n.z) > 0.999);\n  let tangent = normalize(cross(up, n));\n  let bitangent = cross(n, tangent);\n  return normalize(tangent * hLocal.x + bitangent * hLocal.y + n * hLocal.z);\n}\n@compute @workgroup_size(8, 8, 1)\nfn main(@builtin(global_invocation_id) gid: vec3u) {\n  let size = textureDimensions(outputTexture);\n  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }\n  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);\n  let n = faceDirection(gid.z, uv);\n  let v = n;\n  var sum = vec3f(0.0);\n  var totalWeight = 0.0;\n  for (var i = 0u; i < params.sampleCount; i = i + 1u) {\n    let xi = vec2f(f32(i) / f32(params.sampleCount), radicalInverse(i));\n    let h = importanceSampleGGX(xi, n, params.roughness);\n    let l = normalize(2.0 * dot(v, h) * h - v);\n    let nDotL = max(dot(n, l), 0.0);\n    if (nDotL > 0.0) {\n      let d = max(dot(n, h), 0.0001);\n      let a = max(params.roughness * params.roughness, 0.001);\n      let a2 = a * a;\n      let denom = d * d * (a2 - 1.0) + 1.0;\n      let distribution = a2 / max(PI * denom * denom, 0.000001);\n      let pdf = max(distribution * d / max(4.0 * dot(v, h), 0.0001), 0.0001);\n      let texelSolidAngle = 4.0 * PI / (6.0 * params.sourceResolution * params.sourceResolution);\n      // The source cube currently contains only the unfiltered base level.\n      // Keep sampling at LOD 0; sampling an uninitialised mip would corrupt the bake.\n      sum += textureSampleLevel(sourceCube, sourceSampler, l, 0.0).rgb * nDotL;\n      totalWeight += nDotL;\n    }\n  }\n  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(sum / max(totalWeight, 0.0001), 1.0));\n}\n";
