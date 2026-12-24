import { createFullscreenPipeline } from './shaders';

export interface PostProcessingOptions {
  enabled?: boolean;
  /** ACES filmic tone mapping. Scene shaders should output linear HDR values. */
  toneMapping?: 'none' | 'aces';
  exposure?: number;
  vignette?: number;
  chromaticAberration?: number;
}

export interface PostProcessingConfiguration {
  readonly enabled: boolean;
  readonly toneMapping: 'none' | 'aces';
  readonly exposure: number;
  readonly vignette: number;
  readonly chromaticAberration: number;
}

const WGSL_AUTOMATIC_POST = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
struct Params { exposure: f32, vignette: f32, chromatic: f32, toneMapping: f32 };
@group(0) @binding(2) var<uniform> params: Params;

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
  var color = vec3f(red, green, blue) * max(params.exposure, 0.0);
  if (params.toneMapping > 0.5) { color = linearToSrgb(aces(color)); }
  let vignette = 1.0 - clamp(dot(centered, centered) * params.vignette, 0.0, 0.95);
  return vec4f(color * vignette, 1.0);
}
`;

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
  };
}

/**
 * Renderer-managed final composite. The renderer supplies its scene color view
 * and current canvas view each frame; this class owns only the pipeline state.
 */
export class AutomaticPostProcessing {
  readonly device: GPUDevice;
  readonly format: GPUTextureFormat;
  private pipeline: GPURenderPipeline | null = null;
  private sampler: GPUSampler;
  private params: GPUBuffer;
  // Optional post-processing must never intercept the default renderer path.
  // `configure()` is the explicit opt-in that creates the pipeline and enables it.
  private configuration: PostProcessingConfiguration = validate({ enabled: false, toneMapping: 'none' });
  private cachedSource: GPUTextureView | null = null;
  private cachedBindGroup: GPUBindGroup | null = null;
  private readonly uniformData = new Float32Array(4);

  constructor(device: GPUDevice, format: GPUTextureFormat) {
    this.device = device;
    this.format = format;
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.params = device.createBuffer({
      label: 'b3-post-processing-params', size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  get enabled(): boolean { return this.configuration.enabled; }
  get options(): PostProcessingConfiguration { return this.configuration; }

  async configure(options: PostProcessingOptions = {}): Promise<void> {
    const next = validate(options);
    if (!this.pipeline) {
      this.pipeline = await createFullscreenPipeline(this.device, WGSL_AUTOMATIC_POST, {
        format: this.format, label: 'b3-automatic-post-processing',
      });
    }
    this.configuration = next;
    this.cachedSource = null;
    this.cachedBindGroup = null;
    this.uniformData[0] = next.exposure;
    this.uniformData[1] = next.vignette;
    this.uniformData[2] = next.chromaticAberration;
    this.uniformData[3] = next.toneMapping === 'aces' ? 1 : 0;
    this.device.queue.writeBuffer(this.params, 0, this.uniformData);
  }

  /** Encode a final full-screen composite. The caller owns the command encoder. */
  encode(encoder: GPUCommandEncoder, source: GPUTextureView, target: GPUTextureView): void {
    if (!this.configuration.enabled) return;
    if (!this.pipeline) throw new Error('Call configure() before enabling automatic post-processing.');
    if (this.cachedSource !== source || !this.cachedBindGroup) {
      this.cachedBindGroup = this.device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: source },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.params } },
        ],
      });
      this.cachedSource = source;
    }
    const bindGroup = this.cachedBindGroup;
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
  }

  destroy(): void { this.params.destroy(); }
}

export const WGSL_AUTOMATIC_POST_PROCESSING = WGSL_AUTOMATIC_POST;
