// WebGPU start-up and the friendly error for browsers without WebGPU.

export class WebGPUUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebGPUUnsupportedError';
  }
}

export interface GPU {
  readonly device: GPUDevice;
  readonly context: GPUCanvasContext;
  readonly format: GPUTextureFormat;
  readonly canvas: HTMLCanvasElement;
  /** True when the device can time GPU passes (timestamp-query). */
  readonly timestamps: boolean;
}

export function hasWebGPU(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu;
}

export async function initGPU(canvas: HTMLCanvasElement): Promise<GPU> {
  if (!hasWebGPU()) {
    throw new WebGPUUnsupportedError(
      'This browser has no WebGPU. Use a recent Chrome, Edge, Firefox or Safari.',
    );
  }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    throw new WebGPUUnsupportedError('WebGPU is present, but this device has no usable graphics adapter.');
  }
  const timestamps = adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice(
    timestamps ? { requiredFeatures: ['timestamp-query'] } : {},
  );
  const context = canvas.getContext('webgpu');
  if (!context) {
    throw new WebGPUUnsupportedError('Could not get a WebGPU context from the canvas.');
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });
  return { device, context, format, canvas, timestamps };
}

/** Show a full-size message over the canvas when WebGPU cannot start. */
export function showErrorScreen(message: string, container?: HTMLElement | null): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('role', 'alert');
  el.style.cssText = [
    'position:absolute', 'inset:0', 'display:flex', 'align-items:center', 'justify-content:center',
    'padding:24px', 'text-align:center', 'font:16px/1.5 system-ui,sans-serif',
    'color:#f3f6fb', 'background:rgba(10,14,22,0.94)', 'z-index:50', 'white-space:pre-wrap',
  ].join(';');
  el.textContent = message;
  const host = container ?? document.body;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(el);
  return el;
}
