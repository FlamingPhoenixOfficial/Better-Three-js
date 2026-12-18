export declare class WebGPUUnsupportedError extends Error {
    constructor(message: string);
}
export interface GPU {
    readonly device: GPUDevice;
    readonly context: GPUCanvasContext;
    readonly format: GPUTextureFormat;
    readonly canvas: HTMLCanvasElement;
    /** True when the device can time GPU passes (timestamp-query). */
    readonly timestamps: boolean;
}
export declare function hasWebGPU(): boolean;
export declare function initGPU(canvas: HTMLCanvasElement): Promise<GPU>;
/** Show a full-size message over the canvas when WebGPU cannot start. */
export declare function showErrorScreen(message: string, container?: HTMLElement | null): HTMLDivElement;
