import { MaterialSystem, type ShaderMaterial } from 'better-three-js/materials';
import {
  WGSL_COLOR, WGSL_FBM, WGSL_FULLSCREEN_VERTEX, WGSL_NOISE, WGSL_PALETTE, WGSL_SDF,
  WGSL_SHADER_EXAMPLES, normalizeWGSLSource,
} from 'better-three-js/shaders';

const canvas = document.querySelector<HTMLCanvasElement>('#preview')!;
const editor = document.querySelector<HTMLTextAreaElement>('#source')!;
const status = document.querySelector<HTMLElement>('#status')!;
const diagnostics = document.querySelector<HTMLElement>('#diagnostics')!;
const lineCount = document.querySelector<HTMLElement>('#line-count')!;
const preset = document.querySelector<HTMLSelectElement>('#preset')!;
const presetDescription = document.querySelector<HTMLElement>('#preset-description')!;
const compileButton = document.querySelector<HTMLButtonElement>('#compile')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;
const copyButton = document.querySelector<HTMLButtonElement>('#copy')!;
const fpsEl = document.querySelector<HTMLElement>('#fps')!;

const examples = new Map(WGSL_SHADER_EXAMPLES.map((item) => [item.id, item]));
for (const example of WGSL_SHADER_EXAMPLES) {
  const option = document.createElement('option');
  option.value = example.id;
  option.textContent = example.name;
  preset.append(option);
}

let device: GPUDevice | null = null;
let context: GPUCanvasContext | null = null;
let materialSystem: MaterialSystem | null = null;
let material: ShaderMaterial | null = null;
let pointerX = 0.5;
let pointerY = 0.5;
const startTime = performance.now();
let compileGeneration = 0;
let loopStarted = false;
let channel: MessageChannel | null = null;
let frameCount = 0;
let fpsSince = performance.now();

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

function updateDescription(): void {
  const example = examples.get(preset.value);
  presetDescription.textContent = example
    ? `${example.name}: ${example.description}`
    : 'Custom shader source. Shared helpers: b3ValueNoise, b3Voronoi, b3Fbm, b3Ridged, b3Warp, b3Palette, b3SdCircle, b3SdBox, b3Smin, b3HsvToRgb, b3Fresnel, b3ToneMapAces.';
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
  if (!device || !materialSystem) return;
  const generation = ++compileGeneration;
  compileButton.disabled = true;
  setStatus('Compiling WGSL…');
  showDiagnostics('Requesting compiler diagnostics…');
  const started = performance.now();
  try {
    const normalized = normalizeWGSLSource(editor.value);
    const nextMaterial = await materialSystem.create({
      code: [
        WGSL_FULLSCREEN_VERTEX, WGSL_COLOR, WGSL_NOISE, WGSL_FBM, WGSL_SDF, WGSL_PALETTE, normalized.code,
      ].join('\n'),
      format: navigator.gpu.getPreferredCanvasFormat(),
      vertexEntryPoint: 'b3FullscreenVertex',
      fragmentEntryPoint: 'fs',
      uniformSize: 32,
      label: 'shader-playground-user-fragment',
    });
    if (generation !== compileGeneration) return;
    material = nextMaterial;
    const ms = performance.now() - started;
    setStatus(`Compiled in ${ms.toFixed(1)} ms`, 'ok');
    showDiagnostics(normalized.replacements > 0
      ? `Compiled in ${ms.toFixed(1)} ms. Normalized ${normalized.replacements} rich-text character(s) to WGSL-safe punctuation.`
      : `Compiled in ${ms.toFixed(1)} ms. Pipeline created successfully.`);
    startLoop();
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

function startLoop(): void {
  if (loopStarted) return;
  loopStarted = true;
  channel = new MessageChannel();
  channel.port1.onmessage = () => { void frame(); };
  channel.port2.postMessage(0);
}

async function frame(): Promise<void> {
  if (!device || !context || !material || !channel) return;
  resize();
  const now = performance.now();
  const elapsed = (now - startTime) / 1000;
  const uniforms = new Float32Array(8);
  uniforms[0] = elapsed;
  uniforms[2] = canvas.width;
  uniforms[3] = canvas.height;
  uniforms[4] = pointerX;
  uniforms[5] = pointerY;
  material.setUniforms(uniforms);
  const encoder = device.createCommandEncoder({ label: 'shader-playground-frame' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0.02, g: 0.03, b: 0.06, a: 1 },
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  material.bind(pass);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  try {
    // Wait for the GPU so the next frame starts as soon as this one is done.
    // The FPS readout counts completed frames, not display refresh ticks.
    await device.queue.onSubmittedWorkDone();
  } catch {
    return;
  }
  frameCount++;
  const done = performance.now();
  if (done - fpsSince >= 500) {
    const fps = (frameCount * 1000) / (done - fpsSince);
    fpsEl.textContent = `${fps.toFixed(0)} FPS · ${(1000 / Math.max(fps, 0.001)).toFixed(2)} ms`;
    frameCount = 0;
    fpsSince = done;
  }
  channel.port2.postMessage(0);
}

function loadPreset(id: string): void {
  const example = examples.get(id);
  if (!example) return;
  preset.value = id;
  editor.value = example.code;
  updateLineCount();
  updateDescription();
  void compile();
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
    materialSystem = new MaterialSystem(device, navigator.gpu.getPreferredCanvasFormat());
    loadPreset(WGSL_SHADER_EXAMPLES[0].id);
  } catch (error) {
    setStatus('Device initialization failed', 'error');
    showDiagnostics((error as Error).message, true);
    compileButton.disabled = true;
  }
}

compileButton.addEventListener('click', () => void compile());
resetButton.addEventListener('click', () => loadPreset(preset.value));
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(editor.value);
    setStatus('Source copied to clipboard', 'ok');
  } catch {
    setStatus('Clipboard unavailable. Select the source and copy it.', 'error');
  }
});
preset.addEventListener('change', () => loadPreset(preset.value));
editor.addEventListener('input', () => {
  updateLineCount();
  updateDescription();
});
editor.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    void compile();
  }
});
canvas.addEventListener('pointermove', (event) => {
  const rect = canvas.getBoundingClientRect();
  pointerX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  pointerY = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
});

void main();
