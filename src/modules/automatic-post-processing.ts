import { createFullscreenPipeline } from './shaders';
import { WGSL_BLOOM_THRESHOLD, WGSL_GAUSSIAN_BLUR } from './post-processing';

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

const WGSL_AUTOMATIC_POST = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
struct Params {
  exposure: f32,
  vignette: f32,
  chromatic: f32,
  toneMapping: f32,
  bloomStrength: f32,
  pad0: f32,
  pad1: f32,
  pad2: f32,
};
@group(0) @binding(2) var<uniform> params: Params;
@group(0) @binding(3) var bloomTexture: texture_2d<f32>;

fn aces(color: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((color * (a * color + vec3f(b))) / (color * (c * color + vec3f(d)) + vec3f(e)), vec3f(0.0), vec3f(1.0));
}
fn linearToSrgb(color: vec3f) -> vec3f {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - vec3f(0.055);
  return select(high, low, color <= vec3f(0.0031308));
}
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let centered = input.uv * 2.0 - vec2f(1.0);
  let shift = centered * params.chromatic * 0.002;
  let red = textureSample(sourceTexture, sourceSampler, input.uv + shift).r;
  let green = textureSample(sourceTexture, sourceSampler, input.uv).g;
  let blue = textureSample(sourceTexture, sourceSampler, input.uv - shift).b;
  let bloom = textureSample(bloomTexture, sourceSampler, input.uv).rgb * max(params.bloomStrength, 0.0);
  var color = (vec3f(red, green, blue) + bloom) * max(params.exposure, 0.0);
  if (params.toneMapping > 0.5) { color = linearToSrgb(aces(color)); }
  let vignette = 1.0 - clamp(dot(centered, centered) * params.vignette, 0.0, 0.95);
  return vec4f(color * vignette, 1.0);
}
`;

const WGSL_AUTOMATIC_DOF = /* wgsl */ `
@group(0) @binding(0) var colorTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var depthTexture: texture_depth_2d;
struct DofParams {
  focusDistance: f32,
  focusRange: f32,
  maxBlur: f32,
  near: f32,
  far: f32,
  width: f32,
  height: f32,
  pad: f32,
};
@group(0) @binding(3) var<uniform> params: DofParams;

fn linearDepth(depth: f32) -> f32 {
  // WebGPU clip depth is 0..1 (near to far). Convert it to view distance.
  return (params.near * params.far) / max(params.far - depth * (params.far - params.near), 0.0001);
}
fn circleOfConfusion(viewDepth: f32) -> f32 {
  return clamp(abs(viewDepth - params.focusDistance) / max(params.focusRange, 0.0001), 0.0, 1.0);
}
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let center = textureSample(colorTexture, sourceSampler, input.uv);
  let size = vec2f(params.width, params.height);
  let pixel = vec2i(clamp(input.uv * size, vec2f(0.0), size - vec2f(1.0)));
  let centerCoc = circleOfConfusion(linearDepth(textureLoad(depthTexture, pixel, 0)));
  let radius = params.maxBlur * centerCoc;
  let texel = vec2f(1.0) / size;
  var sum = center.rgb;
  var weight = 1.0;
  // 20 taps on a golden-angle spiral give a smooth round blur.
  for (var i = 0u; i < 20u; i = i + 1u) {
    let t = (f32(i) + 0.5) / 20.0;
    let angle = f32(i) * 2.399963229728653;
    let offset = vec2f(cos(angle), sin(angle)) * sqrt(t) * radius * texel;
    sum += textureSample(colorTexture, sourceSampler, input.uv + offset).rgb;
    weight += 1.0;
  }
  let blurred = sum / weight;
  // Sharp pixels keep their exact color; no branch around textureSample, so control flow stays uniform.
  return vec4f(mix(center.rgb, blurred, step(0.001, centerCoc)), center.a);
}
`;

function resolveBloom(value: BloomSetting | undefined): ResolvedBloomOptions | null {
  if (value === undefined || value === false) return null;
  if (value !== true && (typeof value !== 'object' || value === null || Array.isArray(value))) {
    throw new TypeError('Bloom must be true, false or an options object.');
  }
  const options: BloomOptions = value === true ? {} : value;
  const threshold = options.threshold ?? 0.7;
  const knee = options.knee ?? 0.2;
  const strength = options.strength ?? 0.6;
  const radius = options.radius ?? 1.5;
  const passes = options.passes ?? 2;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 4) {
    throw new RangeError('Bloom threshold must be between 0 and 4.');
  }
  if (!Number.isFinite(knee) || knee < 0 || knee > 2) {
    throw new RangeError('Bloom knee must be between 0 and 2.');
  }
  if (!Number.isFinite(strength) || strength < 0 || strength > 4) {
    throw new RangeError('Bloom strength must be between 0 and 4.');
  }
  if (!Number.isFinite(radius) || radius < 0.1 || radius > 4) {
    throw new RangeError('Bloom radius must be between 0.1 and 4.');
  }
  if (!Number.isInteger(passes) || passes < 1 || passes > 4) {
    throw new RangeError('Bloom passes must be an integer between 1 and 4.');
  }
  return { threshold, knee, strength, radius, passes };
}

function resolveDepthOfField(value: DepthOfFieldSetting | undefined): ResolvedDepthOfFieldOptions | null {
  if (value === undefined || value === false) return null;
  if (value !== true && (typeof value !== 'object' || value === null || Array.isArray(value))) {
    throw new TypeError('Depth of field must be true, false or an options object.');
  }
  const options: DepthOfFieldOptions = value === true ? {} : value;
  const focusDistance = options.focusDistance ?? 10;
  const focusRange = options.focusRange ?? 6;
  const maxBlur = options.maxBlur ?? 6;
  if (!Number.isFinite(focusDistance) || focusDistance <= 0) {
    throw new RangeError('Depth of field focusDistance must be greater than zero.');
  }
  if (!Number.isFinite(focusRange) || focusRange <= 0) {
    throw new RangeError('Depth of field focusRange must be greater than zero.');
  }
  if (!Number.isFinite(maxBlur) || maxBlur < 0 || maxBlur > 64) {
    throw new RangeError('Depth of field maxBlur must be between 0 and 64.');
  }
  return { focusDistance, focusRange, maxBlur };
}

function validate(options: PostProcessingOptions): PostProcessingConfiguration {
  const exposure = options.exposure ?? 1;
  const vignette = options.vignette ?? 0;
  const chromaticAberration = options.chromaticAberration ?? 0;
  if (!Number.isFinite(exposure) || exposure <= 0) throw new RangeError('Post-processing exposure must be greater than zero.');
  if (!Number.isFinite(vignette) || vignette < 0 || vignette > 4) throw new RangeError('Vignette must be between 0 and 4.');
  if (!Number.isFinite(chromaticAberration) || chromaticAberration < 0 || chromaticAberration > 8) {
    throw new RangeError('Chromatic aberration must be between 0 and 8.');
  }
  return {
    enabled: options.enabled ?? true,
    toneMapping: options.toneMapping ?? 'none',
    exposure, vignette, chromaticAberration,
    bloom: resolveBloom(options.bloom),
    depthOfField: resolveDepthOfField(options.depthOfField),
  };
}

/**
 * Renderer-managed final composite. The renderer supplies its scene color view,
 * scene depth and current canvas view each frame; this class owns the pipeline
 * state and the intermediate targets for bloom and depth of field.
 */
export class AutomaticPostProcessing {
  readonly device: GPUDevice;
  readonly format: GPUTextureFormat;
  private pipeline: GPURenderPipeline | null = null;
  private dofPipeline: GPURenderPipeline | null = null;
  private thresholdPipeline: GPURenderPipeline | null = null;
  private blurPipeline: GPURenderPipeline | null = null;
  private sampler: GPUSampler;
  private params: GPUBuffer;
  private dofParams: GPUBuffer | null = null;
  private thresholdParams: GPUBuffer | null = null;
  private blurParamsH: GPUBuffer | null = null;
  private blurParamsV: GPUBuffer | null = null;
  // Optional post-processing must never intercept the default renderer path.
  // `configure()` is the explicit opt-in that creates the pipeline and enables it.
  private configuration: PostProcessingConfiguration = validate({ enabled: false, toneMapping: 'none' });
  private cachedSource: GPUTextureView | null = null;
  private cachedBloom: GPUTextureView | null = null;
  private cachedBindGroup: GPUBindGroup | null = null;
  private dofBindSource: GPUTextureView | null = null;
  private dofBindDepth: GPUTextureView | null = null;
  private dofBind: GPUBindGroup | null = null;
  private thresholdBindSource: GPUTextureView | null = null;
  private thresholdBind: GPUBindGroup | null = null;
  private blurHBindSource: GPUTextureView | null = null;
  private blurHBind: GPUBindGroup | null = null;
  private blurVBindSource: GPUTextureView | null = null;
  private blurVBind: GPUBindGroup | null = null;
  private dofTexture: GPUTexture | null = null;
  private dofView: GPUTextureView | null = null;
  private bloomA: GPUTexture | null = null;
  private bloomB: GPUTexture | null = null;
  private bloomAView: GPUTextureView | null = null;
  private bloomBView: GPUTextureView | null = null;
  private targetWidth = 0;
  private targetHeight = 0;
  private bloomWidth = 0;
  private bloomHeight = 0;
  private readonly finalData = new Float32Array(8);
  private readonly dofData = new Float32Array(8);
  private readonly thresholdData = new Float32Array(4);
  private readonly blurDataH = new Float32Array(4);
  private readonly blurDataV = new Float32Array(4);

  constructor(device: GPUDevice, format: GPUTextureFormat) {
    this.device = device;
    this.format = format;
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.params = device.createBuffer({
      label: 'b3-post-processing-params', size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  get enabled(): boolean { return this.configuration.enabled; }
  get options(): PostProcessingConfiguration { return this.configuration; }

  async configure(options: PostProcessingOptions = {}): Promise<void> {
    const next = validate(options);
    if (next.enabled && !this.pipeline) {
      this.pipeline = await createFullscreenPipeline(this.device, WGSL_AUTOMATIC_POST, {
        format: this.format, label: 'b3-automatic-post-processing',
      });
    }
    if (next.depthOfField && !this.dofPipeline) {
      this.dofPipeline = await createFullscreenPipeline(this.device, WGSL_AUTOMATIC_DOF, {
        format: this.format, label: 'b3-automatic-depth-of-field',
      });
      this.dofParams ??= this.device.createBuffer({
        label: 'b3-dof-params', size: 32,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
    }
    if (next.bloom) {
      if (!this.thresholdPipeline) {
        this.thresholdPipeline = await createFullscreenPipeline(this.device, WGSL_BLOOM_THRESHOLD, {
          format: this.format, label: 'b3-bloom-threshold',
        });
      }
      if (!this.blurPipeline) {
        this.blurPipeline = await createFullscreenPipeline(this.device, WGSL_GAUSSIAN_BLUR, {
          format: this.format, label: 'b3-bloom-blur',
        });
      }
      const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
      this.thresholdParams ??= this.device.createBuffer({ label: 'b3-bloom-threshold-params', size: 16, usage });
      this.blurParamsH ??= this.device.createBuffer({ label: 'b3-bloom-blur-h-params', size: 16, usage });
      this.blurParamsV ??= this.device.createBuffer({ label: 'b3-bloom-blur-v-params', size: 16, usage });
    }
    this.configuration = next;
    this.invalidateBindings();
    this.finalData[0] = next.exposure;
    this.finalData[1] = next.vignette;
    this.finalData[2] = next.chromaticAberration;
    this.finalData[3] = next.toneMapping === 'aces' ? 1 : 0;
    this.finalData[4] = next.bloom ? next.bloom.strength : 0;
    this.finalData[5] = 0;
    this.finalData[6] = 0;
    this.finalData[7] = 0;
    this.device.queue.writeBuffer(this.params, 0, this.finalData);
    if (next.bloom && this.thresholdParams) {
      this.thresholdData[0] = next.bloom.threshold;
      this.thresholdData[1] = next.bloom.knee;
      this.thresholdData[2] = 0;
      this.thresholdData[3] = 0;
      this.device.queue.writeBuffer(this.thresholdParams, 0, this.thresholdData);
    }
    if (!next.enabled || (!next.bloom && !next.depthOfField)) this.releaseTargets();
  }

  /** Encode the post-processing passes into a caller-owned command encoder. */
  encode(
    encoder: GPUCommandEncoder,
    source: GPUTextureView,
    target: GPUTextureView,
    frame: PostProcessingFrame = {},
  ): void {
    if (!this.configuration.enabled) return;
    if (!this.pipeline) throw new Error('Call configure() before enabling automatic post-processing.');
    const bloom = this.configuration.bloom;
    const dof = this.configuration.depthOfField;
    let base = source;
    if (bloom || dof) {
      const width = frame.width;
      const height = frame.height;
      if (!Number.isInteger(width) || !Number.isInteger(height) || (width as number) < 1 || (height as number) < 1) {
        throw new RangeError('Bloom and depth of field need the target width and height in pixels.');
      }
      this.ensureTargets(width as number, height as number);
    }
    if (dof) {
      if (!frame.depth) {
        throw new Error('Depth of field needs the scene depth view. Render with the built-in renderer, which passes its depth automatically.');
      }
      const near = frame.near ?? 0.1;
      const far = frame.far ?? 500;
      if (!Number.isFinite(near) || !Number.isFinite(far) || near <= 0 || far <= near) {
        throw new RangeError('Depth of field needs valid camera near and far clip distances.');
      }
      this.encodeDof(encoder, source, frame.depth, near, far, frame.width as number, frame.height as number);
      base = this.dofView!;
    }
    let bloomSource = base;
    if (bloom) {
      this.encodeBloom(encoder, base, bloom);
      bloomSource = this.bloomAView!;
    }
    this.encodeFinal(encoder, base, bloomSource, target);
  }

  destroy(): void {
    this.releaseTargets();
    this.params.destroy();
    this.dofParams?.destroy();
    this.thresholdParams?.destroy();
    this.blurParamsH?.destroy();
    this.blurParamsV?.destroy();
    this.dofParams = null;
    this.thresholdParams = null;
    this.blurParamsH = null;
    this.blurParamsV = null;
  }

  private encodeDof(
    encoder: GPUCommandEncoder,
    source: GPUTextureView,
    depth: GPUTextureView,
    near: number, far: number, width: number, height: number,
  ): void {
    const options = this.configuration.depthOfField!;
    // maxBlur is given for a 1080-tall image, so the look is the same at any size.
    this.dofData[0] = options.focusDistance;
    this.dofData[1] = options.focusRange;
    this.dofData[2] = options.maxBlur * (height / 1080);
    this.dofData[3] = near;
    this.dofData[4] = far;
    this.dofData[5] = width;
    this.dofData[6] = height;
    this.dofData[7] = 0;
    this.device.queue.writeBuffer(this.dofParams!, 0, this.dofData);
    if (this.dofBindSource !== source || this.dofBindDepth !== depth || !this.dofBind) {
      this.dofBind = this.device.createBindGroup({
        layout: this.dofPipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: source },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: depth },
          { binding: 3, resource: { buffer: this.dofParams! } },
        ],
      });
      this.dofBindSource = source;
      this.dofBindDepth = depth;
    }
    this.draw(encoder, this.dofPipeline!, this.dofBind, this.dofView!);
  }

  private encodeBloom(
    encoder: GPUCommandEncoder,
    base: GPUTextureView,
    bloom: ResolvedBloomOptions,
  ): void {
    // The blur shader steps by direction * texelSize. Radius scales the taps.
    this.blurDataH[0] = 1; this.blurDataH[1] = 0;
    this.blurDataH[2] = bloom.radius / this.bloomWidth;
    this.blurDataH[3] = bloom.radius / this.bloomHeight;
    this.blurDataV[0] = 0; this.blurDataV[1] = 1;
    this.blurDataV[2] = bloom.radius / this.bloomWidth;
    this.blurDataV[3] = bloom.radius / this.bloomHeight;
    this.device.queue.writeBuffer(this.blurParamsH!, 0, this.blurDataH);
    this.device.queue.writeBuffer(this.blurParamsV!, 0, this.blurDataV);
    if (this.thresholdBindSource !== base || !this.thresholdBind) {
      this.thresholdBind = this.device.createBindGroup({
        layout: this.thresholdPipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: base },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.thresholdParams! } },
        ],
      });
      this.thresholdBindSource = base;
    }
    this.draw(encoder, this.thresholdPipeline!, this.thresholdBind, this.bloomAView!);
    if (this.blurHBindSource !== this.bloomAView || !this.blurHBind) {
      this.blurHBind = this.device.createBindGroup({
        layout: this.blurPipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.bloomAView! },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.blurParamsH! } },
        ],
      });
      this.blurHBindSource = this.bloomAView;
    }
    if (this.blurVBindSource !== this.bloomBView || !this.blurVBind) {
      this.blurVBind = this.device.createBindGroup({
        layout: this.blurPipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.bloomBView! },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.blurParamsV! } },
        ],
      });
      this.blurVBindSource = this.bloomBView;
    }
    for (let i = 0; i < bloom.passes; i++) {
      this.draw(encoder, this.blurPipeline!, this.blurHBind, this.bloomBView!);
      this.draw(encoder, this.blurPipeline!, this.blurVBind, this.bloomAView!);
    }
  }

  private encodeFinal(
    encoder: GPUCommandEncoder,
    source: GPUTextureView,
    bloomSource: GPUTextureView,
    target: GPUTextureView,
  ): void {
    if (this.cachedSource !== source || this.cachedBloom !== bloomSource || !this.cachedBindGroup) {
      this.cachedBindGroup = this.device.createBindGroup({
        layout: this.pipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: source },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.params } },
          { binding: 3, resource: bloomSource },
        ],
      });
      this.cachedSource = source;
      this.cachedBloom = bloomSource;
    }
    this.draw(encoder, this.pipeline!, this.cachedBindGroup, target);
  }

  private draw(encoder: GPUCommandEncoder, pipeline: GPURenderPipeline, bindGroup: GPUBindGroup, target: GPUTextureView): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
  }

  private ensureTargets(width: number, height: number): void {
    if (width === this.targetWidth && height === this.targetHeight) return;
    this.releaseTargets();
    this.targetWidth = width;
    this.targetHeight = height;
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    if (this.configuration.depthOfField) {
      this.dofTexture = this.device.createTexture({
        label: 'b3-dof-color', size: [width, height, 1], format: this.format, usage,
      });
      this.dofView = this.dofTexture.createView();
    }
    if (this.configuration.bloom) {
      // Bloom runs at half resolution: smaller and naturally softer.
      this.bloomWidth = Math.max(1, Math.floor(width / 2));
      this.bloomHeight = Math.max(1, Math.floor(height / 2));
      this.bloomA = this.device.createTexture({
        label: 'b3-bloom-a', size: [this.bloomWidth, this.bloomHeight, 1], format: this.format, usage,
      });
      this.bloomB = this.device.createTexture({
        label: 'b3-bloom-b', size: [this.bloomWidth, this.bloomHeight, 1], format: this.format, usage,
      });
      this.bloomAView = this.bloomA.createView();
      this.bloomBView = this.bloomB.createView();
    }
    this.invalidateBindings();
  }

  private releaseTargets(): void {
    this.dofTexture?.destroy();
    this.bloomA?.destroy();
    this.bloomB?.destroy();
    this.dofTexture = null;
    this.dofView = null;
    this.bloomA = null;
    this.bloomB = null;
    this.bloomAView = null;
    this.bloomBView = null;
    this.targetWidth = 0;
    this.targetHeight = 0;
    this.bloomWidth = 0;
    this.bloomHeight = 0;
    this.invalidateBindings();
  }

  private invalidateBindings(): void {
    this.cachedSource = null;
    this.cachedBloom = null;
    this.cachedBindGroup = null;
    this.dofBindSource = null;
    this.dofBindDepth = null;
    this.dofBind = null;
    this.thresholdBindSource = null;
    this.thresholdBind = null;
    this.blurHBindSource = null;
    this.blurHBind = null;
    this.blurVBindSource = null;
    this.blurVBind = null;
  }
}

export const WGSL_AUTOMATIC_POST_PROCESSING = WGSL_AUTOMATIC_POST;
export const WGSL_AUTOMATIC_DEPTH_OF_FIELD = WGSL_AUTOMATIC_DOF;
