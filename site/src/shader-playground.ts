import { createFullscreenPipeline, normalizeWGSLSource, WGSL_COLOR, WGSL_NOISE } from 'better-three-js/shaders';

const presets: Record<string, string> = {
  aurora: `struct Globals {
  time: f32,
  resolution: vec2f,
  mouse: vec2f,
}
@group(0) @binding(0) var<uniform> globals: Globals;

@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv;
  let aspect = globals.resolution.x / max(globals.resolution.y, 1.0);
  let p = (uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let drift = globals.time * 0.18 + (globals.mouse.x - 0.5) * 0.9;
  let wave = sin(p.x * 7.0 + drift + sin(p.y * 5.0 - drift) * 1.4);
  let band = exp(-abs(p.y - wave * 0.12 - 0.12) * 13.0);
  let glow = exp(-abs(p.y + wave * 0.08 + 0.18) * 8.0);
  let hue = 0.48 + 0.16 * sin(globals.time * 0.12 + p.x * 1.8);
  let color = b3HsvToRgb(vec3f(hue, 0.72, 0.18 + band * 0.9 + glow * 0.45));
  return vec4f(color, 1.0);
}`,
  plasma: `struct Globals {
  time: f32,
  resolution: vec2f,
  mouse: vec2f,
}
@group(0) @binding(0) var<uniform> globals: Globals;

@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv;
  let t = globals.time * 0.7;
  let v = sin(uv.x * 10.0 + t) + sin(uv.y * 12.0 - t);
  let v2 = sin((uv.x + uv.y) * 8.0 + t * 1.3);
  let hue = fract((v + v2 + 3.0) * 0.13);
  let color = b3HsvToRgb(vec3f(hue, 0.82, 0.25 + 0.75 * abs(sin(v * 0.8))));
  return vec4f(color, 1.0);
}`,
  noise: `struct Globals {
  time: f32,
  resolution: vec2f,
  mouse: vec2f,
}
@group(0) @binding(0) var<uniform> globals: Globals;

@fragment
fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
  let uv = input.uv * 5.0 + (globals.mouse - vec2f(0.5)) * 1.2;
  let n = b3ValueNoise(uv + vec2f(globals.time * 0.12, globals.time * 0.08));
  let ridge = 1.0 - abs(n * 2.0 - 1.0);
  let color = mix(vec3f(0.015, 0.04, 0.11), vec3f(0.18, 0.82, 0.92), ridge);
  return vec4f(color, 1.0);
}`,
};

const canvas = document.querySelector<HTMLCanvasElement>('#preview')!;
const editor = document.querySelector<HTMLTextAreaElement>('#source')!;
const status = document.querySelector<HTMLElement>('#status')!;
const diagnostics = document.querySelector<HTMLElement>('#diagnostics')!;
const lineCount = document.querySelector<HTMLElement>('#line-count')!;
const preset = document.querySelector<HTMLSelectElement>('#preset')!;
const compileButton = document.querySelector<HTMLButtonElement>('#compile')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;

let device: GPUDevice | null = null;
let context: GPUCanvasContext | null = null;
let pipeline: GPURenderPipeline | null = null;
let uniformBuffer: GPUBuffer | null = null;
let bindGroup: GPUBindGroup | null = null;
let pointerX = 0.5;
let pointerY = 0.5;
let startTime = performance.now();
let compileGeneration = 0;
let lastFrame = 0;

function setStatus(message: string, kind = ''): void {
  status.textContent = message;
  status.className = `status ${kind}`;
}

function showDiagnostics(message: string, isError = false): void {
  diagnostics.textContent = message;
  diagnostics.className = isError ? '' : 'empty';
}

function updateLineCount(): void {
  lineCount.textContent = `${editor.value.split('\n').length} lines`;
}

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

async function compile(): Promise<void> {
  if (!device || !uniformBuffer) return;
  const generation = ++compileGeneration;
  compileButton.disabled = true;
  setStatus('Compiling WGSL…');
  showDiagnostics('Requesting compiler diagnostics…');
  try {
    const nextPipeline = await createFullscreenPipeline(device, `${WGSL_COLOR}\n${WGSL_NOISE}\n${editor.value}`, {
      format: navigator.gpu.getPreferredCanvasFormat(),
      label: 'shader-playground-user-fragment',
    });
    if (generation !== compileGeneration) return;
    const nextBindGroup = device.createBindGroup({
      layout: nextPipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });
    pipeline = nextPipeline;
    bindGroup = nextBindGroup;
    setStatus('Compiled successfully', 'ok');
    showDiagnostics(normalized.replacements > 0
      ? `Compiled successfully. Normalized ${normalized.replacements} rich-text character(s) to WGSL-safe punctuation.`
      : 'No compilation errors. Pipeline created successfully.');
  } catch (error) {
    if (generation !== compileGeneration) return;
    const detail = error as Error & { diagnostics?: { lineNum: number; linePos: number; message: string }[] };
    const formatted = detail.diagnostics?.map((d) => `Line ${d.lineNum}, column ${d.linePos}: ${d.message}`).join('\n') ?? detail.message;
    setStatus('Compilation failed', 'error');
    showDiagnostics(formatted, true);
  } finally {
    if (generation === compileGeneration) compileButton.disabled = false;
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!device || !context || !uniformBuffer || !pipeline || !bindGroup) return;
  if (now - lastFrame < 15) return;
  lastFrame = now;
  resize();
  const elapsed = (now - startTime) / 1000;
  const uniforms = new Float32Array(8);
  uniforms[0] = elapsed;
  uniforms[2] = canvas.width;
  uniforms[3] = canvas.height;
  uniforms[4] = pointerX;
  uniforms[5] = pointerY;
  device.queue.writeBuffer(uniformBuffer, 0, uniforms);
  const encoder = device.createCommandEncoder({ label: 'shader-playground-frame' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0.02, g: 0.03, b: 0.06, a: 1 },
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

async function main(): Promise<void> {
  if (!('gpu' in navigator) || !navigator.gpu) {
    setStatus('WebGPU unavailable', 'error');
    showDiagnostics('This playground needs a browser with WebGPU enabled (for example, a current Chrome or Edge build) and a compatible GPU.', true);
    compileButton.disabled = true;
    return;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No compatible WebGPU adapter was found.');
    device = await adapter.requestDevice();
    context = canvas.getContext('webgpu')!;
    context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
    uniformBuffer = device.createBuffer({ label: 'shader-playground-uniforms', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    editor.value = presets.aurora;
    updateLineCount();
    await compile();
    requestAnimationFrame(frame);
  } catch (error) {
    setStatus('Device initialization failed', 'error');
    showDiagnostics((error as Error).message, true);
    compileButton.disabled = true;
  }
}

compileButton.addEventListener('click', () => void compile());
resetButton.addEventListener('click', () => {
  editor.value = presets[preset.value];
  updateLineCount();
  void compile();
});
preset.addEventListener('change', () => {
  editor.value = presets[preset.value];
  updateLineCount();
  void compile();
});
editor.addEventListener('input', updateLineCount);
canvas.addEventListener('pointermove', (event) => {
  const rect = canvas.getBoundingClientRect();
  pointerX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  pointerY = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
});

void main();
