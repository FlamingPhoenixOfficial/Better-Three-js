import { compileWGSL, createFullscreenPipeline, type ShaderCompileOptions } from './shaders';

export interface FullscreenPass {
  readonly pipeline: GPURenderPipeline;
  /** Encode a full-screen triangle into a caller-owned render encoder. */
  encode(
    encoder: GPUCommandEncoder,
    target: GPUTextureView,
    bindGroup?: GPUBindGroup,
    clearValue?: readonly [number, number, number, number],
  ): void;
}

export interface ComputePass {
  readonly pipeline: GPUComputePipeline;
  /** Encode a compute dispatch into a caller-owned command encoder. */
  encode(
    encoder: GPUCommandEncoder,
    workgroups: readonly [number, number, number],
    bindGroup?: GPUBindGroup,
  ): void;
}

/** Compile a fragment effect using the shared full-screen triangle vertex stage. */
export async function createFullscreenPass(
  device: GPUDevice,
  fragmentCode: string,
  options: ShaderCompileOptions & { format: GPUTextureFormat } ,
): Promise<FullscreenPass> {
  const pipeline = await createFullscreenPipeline(device, fragmentCode, options);
  return {
    pipeline,
    encode(encoder, target, bindGroup, clearValue = [0, 0, 0, 0]) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: target,
          clearValue: { r: clearValue[0], g: clearValue[1], b: clearValue[2], a: clearValue[3] },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      pass.setPipeline(pipeline);
      if (bindGroup) pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
    },
  };
}

/** Compile a custom WGSL compute pass for graph-scheduled GPU work. */
export async function createComputePass(
  device: GPUDevice,
  code: string,
  options: ShaderCompileOptions & { entryPoint?: string } = {},
): Promise<ComputePass> {
  const module = await compileWGSL(device, code, options);
  const pipeline = await device.createComputePipelineAsync({
    label: options.label ?? 'b3-custom-compute-pass',
    layout: 'auto',
    compute: { module, entryPoint: options.entryPoint ?? 'main' },
  });
  return {
    pipeline,
    encode(encoder, workgroups, bindGroup) {
      if (workgroups.some((value) => !Number.isInteger(value) || value < 1)) {
        throw new RangeError('Compute workgroup dimensions must be positive integers.');
      }
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      if (bindGroup) pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(workgroups[0], workgroups[1], workgroups[2]);
      pass.end();
    },
  };
}

/** Bright-pass extraction with a soft threshold knee. */
export const WGSL_BLOOM_THRESHOLD = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
struct BloomThresholdParams { threshold: f32, knee: f32, pad0: f32, pad1: f32 };
@group(0) @binding(2) var<uniform> params: BloomThresholdParams;
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let color = textureSample(sourceTexture, sourceSampler, input.uv).rgb;
  let brightness = max(color.r, max(color.g, color.b));
  let soft = clamp(brightness - params.threshold + params.knee, 0.0, 2.0 * params.knee);
  let contribution = max(brightness - params.threshold, soft * soft / max(4.0 * params.knee, 0.0001));
  return vec4f(color * contribution / max(brightness, 0.0001), 1.0);
}
`;

/** Separable 9-tap Gaussian blur. Set direction to (1,0) or (0,1). */
export const WGSL_GAUSSIAN_BLUR = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
struct BlurParams { direction: vec2f, texelSize: vec2f };
@group(0) @binding(2) var<uniform> params: BlurParams;
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let stepUv = params.direction * params.texelSize;
  var color = textureSample(sourceTexture, sourceSampler, input.uv).rgb * 0.227027;
  color += textureSample(sourceTexture, sourceSampler, input.uv + stepUv * 1.384615).rgb * 0.316216;
  color += textureSample(sourceTexture, sourceSampler, input.uv - stepUv * 1.384615).rgb * 0.316216;
  color += textureSample(sourceTexture, sourceSampler, input.uv + stepUv * 3.230769).rgb * 0.070270;
  color += textureSample(sourceTexture, sourceSampler, input.uv - stepUv * 3.230769).rgb * 0.070270;
  return vec4f(color, 1.0);
}
`;

/** Combine scene color and blurred bloom contribution. */
export const WGSL_BLOOM_COMPOSITE = /* wgsl */ `
@group(0) @binding(0) var sceneTexture: texture_2d<f32>;
@group(0) @binding(1) var bloomTexture: texture_2d<f32>;
@group(0) @binding(2) var sourceSampler: sampler;
struct BloomCompositeParams { strength: f32, pad0: f32, pad1: f32, pad2: f32 };
@group(0) @binding(3) var<uniform> params: BloomCompositeParams;
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let scene = textureSample(sceneTexture, sourceSampler, input.uv);
  let bloom = textureSample(bloomTexture, sourceSampler, input.uv);
  return vec4f(scene.rgb + bloom.rgb * max(params.strength, 0.0), scene.a);
}
`;

/** Depth-aware blur. Depth input must be a sampleable depth texture. */
export const WGSL_DEPTH_OF_FIELD = /* wgsl */ `
@group(0) @binding(0) var colorTexture: texture_2d<f32>;
@group(0) @binding(1) var depthTexture: texture_depth_2d;
@group(0) @binding(2) var sourceSampler: sampler;
struct DofParams { focusDepth: f32, focusRange: f32, maxBlur: f32, pad0: f32, texelSize: vec2f, pad1: vec2f };
@group(0) @binding(3) var<uniform> params: DofParams;
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let depth = textureSampleLevel(depthTexture, sourceSampler, input.uv, 0.0);
  let coc = clamp(abs(depth - params.focusDepth) / max(params.focusRange, 0.0001), 0.0, 1.0);
  let radius = coc * max(params.maxBlur, 0.0);
  let delta = params.texelSize * radius;
  var color = textureSample(colorTexture, sourceSampler, input.uv).rgb * 0.2;
  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(delta.x, 0.0)).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv - vec2f(delta.x, 0.0)).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(0.0, delta.y)).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv - vec2f(0.0, delta.y)).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv + delta).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv - delta).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(delta.x, -delta.y)).rgb * 0.1;
  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(-delta.x, delta.y)).rgb * 0.1;
  let original = textureSample(colorTexture, sourceSampler, input.uv);
  return vec4f(mix(original.rgb, color, coc), original.a);
}
`;

/** Vignette and subtle chromatic aberration for custom screen-space styling. */
export const WGSL_SCREEN_SPACE = /* wgsl */ `
@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
struct ScreenParams { vignette: f32, chromatic: f32, pad0: f32, pad1: f32 };
@group(0) @binding(2) var<uniform> params: ScreenParams;
@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let centered = input.uv * 2.0 - vec2f(1.0);
  let radius = dot(centered, centered);
  let shift = centered * params.chromatic * 0.002;
  let red = textureSample(sourceTexture, sourceSampler, input.uv + shift).r;
  let green = textureSample(sourceTexture, sourceSampler, input.uv).g;
  let blue = textureSample(sourceTexture, sourceSampler, input.uv - shift).b;
  let vignette = 1.0 - clamp(radius * params.vignette, 0.0, 0.9);
  return vec4f(vec3f(red, green, blue) * vignette, 1.0);
}
`;
