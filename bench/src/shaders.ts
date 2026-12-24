import { compileWGSL, WGSL_COLOR, WGSL_FULLSCREEN_VERTEX, WGSL_NOISE } from 'better-three-js/shaders';

declare global {
  interface Window {
    shaderBenchDone?: boolean;
    shaderBenchResult?: Record<string, unknown>;
    shaderBenchError?: string;
  }
}

const state = document.getElementById('state')!;
const result = document.getElementById('result')!;
const metrics = document.getElementById('metrics')!;
const params = new URLSearchParams(location.search);
const variants = Math.max(1, Math.min(64, Number(params.get('variants') ?? 24)));
const dispatches = Math.max(1, Math.min(64, Number(params.get('dispatches') ?? 16)));

function percentile(values: number[], p: number): number {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
}

async function run(): Promise<void> {
  if (!navigator.gpu) throw new Error('WebGPU is unavailable in this browser.');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter was found.');
  const device = await adapter.requestDevice();
  const info = adapter.info;
  const adapterName = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') || 'unknown adapter';

  const moduleTimes: number[] = [];
  const pipelineTimes: number[] = [];
  const pipelines: GPUComputePipeline[] = [];
  state.textContent = `Compiling WGSL toolkit and ${variants} variants on ${adapterName}…`;

  const librarySource = `
    ${WGSL_NOISE}
    ${WGSL_COLOR}
    ${WGSL_FULLSCREEN_VERTEX}
    @fragment
    fn fragmentMain(input: B3FullscreenOut) -> @location(0) vec4f {
      let n = b3ValueNoise(input.uv * 8.0);
      let rim = b3Fresnel(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, 1.0), 3.0);
      let color = b3ToneMapAces(vec3f(0.08, 0.25, 0.8) * (0.4 + n + rim));
      return vec4f(color, 1.0);
    }
  `;
  const libraryStart = performance.now();
  const libraryModule = await compileWGSL(device, librarySource, { label: 'b3-shader-chunks' });
  const libraryCompileMs = performance.now() - libraryStart;
  const libraryPipelineStart = performance.now();
  await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: libraryModule, entryPoint: 'b3FullscreenVertex' },
    fragment: { module: libraryModule, entryPoint: 'fragmentMain', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list' },
    label: 'b3-shader-chunks-pipeline',
  });
  const libraryPipelineMs = performance.now() - libraryPipelineStart;

  for (let i = 0; i < variants; i++) {
    const source = `
      const VARIANT: f32 = ${(i + 1) * 0.03125};
      @group(0) @binding(0) var<storage, read_write> output: array<f32>;
      @compute @workgroup_size(256)
      fn main(@builtin(global_invocation_id) gid: vec3u) {
        let index = gid.x;
        if (index >= arrayLength(&output)) { return; }
        let x = f32(index) * 0.001 + VARIANT;
        output[index] = sin(x) * cos(x * 0.37) + sqrt(abs(x) + 1.0);
      }
    `;
    const start = performance.now();
    const module = await compileWGSL(device, source, { label: `shader-bench-${i}` });
    moduleTimes.push(performance.now() - start);
    const pipelineStart = performance.now();
    const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'main' },
      label: `shader-pipeline-${i}`,
    });
    pipelineTimes.push(performance.now() - pipelineStart);
    pipelines.push(pipeline);
  }

  const output = device.createBuffer({
    size: 65536 * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const bindGroups = pipelines.map((pipeline) => device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: output } }],
  }));

  // Warm up every pipeline before recording the dispatch timing.
  for (let i = 0; i < pipelines.length; i++) {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipelines[i]);
    pass.setBindGroup(0, bindGroups[i]);
    pass.dispatchWorkgroups(256);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
  await device.queue.onSubmittedWorkDone();

  const dispatchTimes: number[] = [];
  for (let run = 0; run < dispatches; run++) {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    const index = run % pipelines.length;
    pass.setPipeline(pipelines[index]);
    pass.setBindGroup(0, bindGroups[index]);
    pass.dispatchWorkgroups(256);
    pass.end();
    const start = performance.now();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    dispatchTimes.push(performance.now() - start);
  }
  const summary = {
    adapter: adapterName,
    shaderToolkit: { compileMs: libraryCompileMs, renderPipelineMs: libraryPipelineMs },
    variants,
    dispatches,
    shaderCompileMs: {
      total: moduleTimes.reduce((a, b) => a + b, 0),
      median: percentile(moduleTimes, 0.5),
      p95: percentile(moduleTimes, 0.95),
    },
    pipelineCreateMs: {
      total: pipelineTimes.reduce((a, b) => a + b, 0),
      median: percentile(pipelineTimes, 0.5),
      p95: percentile(pipelineTimes, 0.95),
    },
    gpuDispatchCompleteMs: {
      median: percentile(dispatchTimes, 0.5),
      p95: percentile(dispatchTimes, 0.95),
      samples: dispatchTimes,
      elementsPerDispatch: 65536,
    },
  };
  window.shaderBenchResult = summary;
  window.shaderBenchDone = true;
  state.textContent = `Complete · ${adapterName}`;
  metrics.innerHTML = [
    ['Shader compile total', summary.shaderCompileMs.total.toFixed(2) + ' ms'],
    ['Pipeline create total', summary.pipelineCreateMs.total.toFixed(2) + ' ms'],
    ['GPU dispatch median', summary.gpuDispatchCompleteMs.median.toFixed(2) + ' ms'],
  ].map(([label, value]) => `<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join('');
  result.textContent = JSON.stringify(summary, null, 2);
  output.destroy();
  device.destroy();
}

void run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.shaderBenchError = message;
  window.shaderBenchDone = true;
  state.textContent = 'Benchmark failed';
  result.textContent = message;
});
