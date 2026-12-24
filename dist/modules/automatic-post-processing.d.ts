/** Bloom (bright glow) settings. All fields are optional. */
export interface BloomOptions {
    /** Brightness where the glow starts. Scene color is 0 to 1. Default: 0.7. */
    threshold?: number;
    /** Soft edge below the threshold. Default: 0.2. */
    knee?: number;
    /** How much glow is added to the final image. Default: 0.6. */
    strength?: number;
    /** Spread of the blur, as a scale on the blur taps. Default: 1.5. */
    radius?: number;
    /** Number of blur pairs (one horizontal and one vertical pass each), 1 to 4. Default: 2. */
    passes?: number;
}
/** Depth-of-field (focus blur) settings. All fields are optional. */
export interface DepthOfFieldOptions {
    /** Distance from the camera to the sharp plane, in world units. Default: 10. */
    focusDistance?: number;
    /** Distance from the focus plane where the blur reaches its full size, in world units. Default: 6. */
    focusRange?: number;
    /** Largest blur radius in pixels for a 1080-pixel-tall image; scales with the render height. Default: 6. */
    maxBlur?: number;
}
export type BloomSetting = boolean | BloomOptions;
export type DepthOfFieldSetting = boolean | DepthOfFieldOptions;
export interface PostProcessingOptions {
    enabled?: boolean;
    /** ACES filmic tone mapping. Scene shaders should output linear HDR values. */
    toneMapping?: 'none' | 'aces';
    exposure?: number;
    vignette?: number;
    chromaticAberration?: number;
    /** Add a soft glow around bright pixels. `true` uses the default settings. */
    bloom?: BloomSetting;
    /** Blur pixels away from a focus distance, using the scene depth. `true` uses the default settings. */
    depthOfField?: DepthOfFieldSetting;
}
export interface ResolvedBloomOptions {
    readonly threshold: number;
    readonly knee: number;
    readonly strength: number;
    readonly radius: number;
    readonly passes: number;
}
export interface ResolvedDepthOfFieldOptions {
    readonly focusDistance: number;
    readonly focusRange: number;
    readonly maxBlur: number;
}
export interface PostProcessingConfiguration {
    readonly enabled: boolean;
    readonly toneMapping: 'none' | 'aces';
    readonly exposure: number;
    readonly vignette: number;
    readonly chromaticAberration: number;
    readonly bloom: ResolvedBloomOptions | null;
    readonly depthOfField: ResolvedDepthOfFieldOptions | null;
}
/** Per-frame inputs for effects that need the camera or render size. */
export interface PostProcessingFrame {
    /** Sampleable scene depth view. Needed when depth of field is on. */
    depth?: GPUTextureView;
    /** Camera near clip distance. Depth of field uses it to linearize depth. */
    near?: number;
    /** Camera far clip distance. Depth of field uses it to linearize depth. */
    far?: number;
    /** Render target width in pixels. Needed when bloom or depth of field is on. */
    width?: number;
    /** Render target height in pixels. Needed when bloom or depth of field is on. */
    height?: number;
}
/**
 * Renderer-managed final composite. The renderer supplies its scene color view,
 * scene depth and current canvas view each frame; this class owns the pipeline
 * state and the intermediate targets for bloom and depth of field.
 */
export declare class AutomaticPostProcessing {
    readonly device: GPUDevice;
    readonly format: GPUTextureFormat;
    private pipeline;
    private dofPipeline;
    private thresholdPipeline;
    private blurPipeline;
    private sampler;
    private params;
    private dofParams;
    private thresholdParams;
    private blurParamsH;
    private blurParamsV;
    private configuration;
    private cachedSource;
    private cachedBloom;
    private cachedBindGroup;
    private dofBindSource;
    private dofBindDepth;
    private dofBind;
    private thresholdBindSource;
    private thresholdBind;
    private blurHBindSource;
    private blurHBind;
    private blurVBindSource;
    private blurVBind;
    private dofTexture;
    private dofView;
    private bloomA;
    private bloomB;
    private bloomAView;
    private bloomBView;
    private targetWidth;
    private targetHeight;
    private bloomWidth;
    private bloomHeight;
    private readonly finalData;
    private readonly dofData;
    private readonly thresholdData;
    private readonly blurDataH;
    private readonly blurDataV;
    constructor(device: GPUDevice, format: GPUTextureFormat);
    get enabled(): boolean;
    get options(): PostProcessingConfiguration;
    configure(options?: PostProcessingOptions): Promise<void>;
    /** Encode the post-processing passes into a caller-owned command encoder. */
    encode(encoder: GPUCommandEncoder, source: GPUTextureView, target: GPUTextureView, frame?: PostProcessingFrame): void;
    destroy(): void;
    private encodeDof;
    private encodeBloom;
    private encodeFinal;
    private draw;
    private ensureTargets;
    private releaseTargets;
    private invalidateBindings;
}
export declare const WGSL_AUTOMATIC_POST_PROCESSING = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\nstruct Params {\n  exposure: f32,\n  vignette: f32,\n  chromatic: f32,\n  toneMapping: f32,\n  bloomStrength: f32,\n  pad0: f32,\n  pad1: f32,\n  pad2: f32,\n};\n@group(0) @binding(2) var<uniform> params: Params;\n@group(0) @binding(3) var bloomTexture: texture_2d<f32>;\n\nfn aces(color: vec3f) -> vec3f {\n  let a = 2.51;\n  let b = 0.03;\n  let c = 2.43;\n  let d = 0.59;\n  let e = 0.14;\n  return clamp((color * (a * color + vec3f(b))) / (color * (c * color + vec3f(d)) + vec3f(e)), vec3f(0.0), vec3f(1.0));\n}\nfn linearToSrgb(color: vec3f) -> vec3f {\n  let low = color * 12.92;\n  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - vec3f(0.055);\n  return select(high, low, color <= vec3f(0.0031308));\n}\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let centered = input.uv * 2.0 - vec2f(1.0);\n  let shift = centered * params.chromatic * 0.002;\n  let red = textureSample(sourceTexture, sourceSampler, input.uv + shift).r;\n  let green = textureSample(sourceTexture, sourceSampler, input.uv).g;\n  let blue = textureSample(sourceTexture, sourceSampler, input.uv - shift).b;\n  let bloom = textureSample(bloomTexture, sourceSampler, input.uv).rgb * max(params.bloomStrength, 0.0);\n  var color = (vec3f(red, green, blue) + bloom) * max(params.exposure, 0.0);\n  if (params.toneMapping > 0.5) { color = linearToSrgb(aces(color)); }\n  let vignette = 1.0 - clamp(dot(centered, centered) * params.vignette, 0.0, 0.95);\n  return vec4f(color * vignette, 1.0);\n}\n";
export declare const WGSL_AUTOMATIC_DEPTH_OF_FIELD = "\n@group(0) @binding(0) var colorTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var depthTexture: texture_depth_2d;\nstruct DofParams {\n  focusDistance: f32,\n  focusRange: f32,\n  maxBlur: f32,\n  near: f32,\n  far: f32,\n  width: f32,\n  height: f32,\n  pad: f32,\n};\n@group(0) @binding(3) var<uniform> params: DofParams;\n\nfn linearDepth(depth: f32) -> f32 {\n  // WebGPU clip depth is 0..1 (near to far). Convert it to view distance.\n  return (params.near * params.far) / max(params.far - depth * (params.far - params.near), 0.0001);\n}\nfn circleOfConfusion(viewDepth: f32) -> f32 {\n  return clamp(abs(viewDepth - params.focusDistance) / max(params.focusRange, 0.0001), 0.0, 1.0);\n}\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let center = textureSample(colorTexture, sourceSampler, input.uv);\n  let size = vec2f(params.width, params.height);\n  let pixel = vec2i(clamp(input.uv * size, vec2f(0.0), size - vec2f(1.0)));\n  let centerCoc = circleOfConfusion(linearDepth(textureLoad(depthTexture, pixel, 0)));\n  let radius = params.maxBlur * centerCoc;\n  let texel = vec2f(1.0) / size;\n  var sum = center.rgb;\n  var weight = 1.0;\n  // 20 taps on a golden-angle spiral give a smooth round blur.\n  for (var i = 0u; i < 20u; i = i + 1u) {\n    let t = (f32(i) + 0.5) / 20.0;\n    let angle = f32(i) * 2.399963229728653;\n    let offset = vec2f(cos(angle), sin(angle)) * sqrt(t) * radius * texel;\n    sum += textureSample(colorTexture, sourceSampler, input.uv + offset).rgb;\n    weight += 1.0;\n  }\n  let blurred = sum / weight;\n  // Sharp pixels keep their exact color; no branch around textureSample, so control flow stays uniform.\n  return vec4f(mix(center.rgb, blurred, step(0.001, centerCoc)), center.a);\n}\n";
