// Better-Three-js: a small, fast, WebGPU-first 3D game library.

export { createGame, Game, type GameOptions, type UpdateFn } from './core/game';
export { Cube, Sphere, Plane, createMesh, type MeshDef, type GeometryData } from './meshes';
export type { Color, Model, Texture } from './types';
export { WebGPUUnsupportedError, hasWebGPU, showErrorScreen } from './gpu/device';
export { Cameras, type CameraRig, type CameraTarget, type TopDownOptions, type ThirdPersonOptions } from './core/cameras';
export { World, type Entity, type SpawnOptions, type Spawnable } from './core/world';
export type { Stick, PointerState, GamepadState } from './core/input';
export type { LightOptions } from './render/renderer';
export type { Stats } from './core/stats';
export { Vfx, type VfxOptions, type VfxBlend, type VfxShape } from './render/vfx';
export { Nanite, buildNaniteMesh, type NaniteOptions, type NaniteBuildOptions, type NaniteMeshData } from './render/nanite';
export { loadGLTF, parseGLTF, toModel, type ParsedGLTF } from './gltf';
export {
  clamp, quatMul, quatFromEuler, quatRotate,
  mat4Perspective, mat4Ortho, mat4LookAt, mat4Multiply, frustumPlanes,
} from './core/math';

export { MaterialSystem, ShaderMaterial, type ShaderMaterialDescriptor, type MeshShaderMaterial, type MaterialTextureSlot, type MaterialSamplerSlot } from './modules/materials';
export { normalizeWGSLSource, compileWGSL, ShaderCompilationError, WGSL_MESH_MATERIAL, WGSL_PBR_MESH, type ShaderDiagnostic } from './modules/shaders';
export { createPbrMeshMaterial, type PbrMaterialOptions } from './modules/pbr';
export { createFullscreenPass, createComputePass, WGSL_BLOOM_THRESHOLD, WGSL_GAUSSIAN_BLUR, WGSL_BLOOM_COMPOSITE, WGSL_DEPTH_OF_FIELD, WGSL_SCREEN_SPACE, type FullscreenPass, type ComputePass } from './modules/post-processing';

export { RenderGraph, CompiledRenderGraph, type GraphTextureHandle, type GraphPassDescriptor, type GraphPassContext } from './modules/render-graph';

// Optional utility modules; imported from dedicated subpaths to keep the core lean.

export { createEnvironmentMap, WGSL_EQUIRECT_TO_CUBE, WGSL_ENVIRONMENT_PREFILTER, type EnvironmentMap, type EnvironmentMapOptions } from './modules/environment';

export { AutomaticPostProcessing, WGSL_AUTOMATIC_POST_PROCESSING, WGSL_AUTOMATIC_DEPTH_OF_FIELD, type PostProcessingOptions, type PostProcessingConfiguration, type PostProcessingFrame, type BloomOptions, type DepthOfFieldOptions, type BloomSetting, type DepthOfFieldSetting, type ResolvedBloomOptions, type ResolvedDepthOfFieldOptions } from './modules/automatic-post-processing';
