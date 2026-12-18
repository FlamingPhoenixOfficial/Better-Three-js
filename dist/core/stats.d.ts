export declare class Stats {
    fps: number;
    frameMs: number;
    objects: number;
    drawCalls: number;
    particles: number;
    gpuMs: number;
    private el;
    private frames;
    private acc;
    private gpuAcc;
    private gpuN;
    private visible;
    get shown(): boolean;
    show(): void;
    hide(): void;
    toggle(): void;
    tick(frameDt: number, objects: number, drawCalls: number, particles?: number, gpuMs?: number): void;
    dispose(): void;
}
