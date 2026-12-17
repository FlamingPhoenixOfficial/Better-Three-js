export declare class Stats {
    fps: number;
    frameMs: number;
    objects: number;
    drawCalls: number;
    private el;
    private frames;
    private acc;
    private visible;
    get shown(): boolean;
    show(): void;
    hide(): void;
    toggle(): void;
    tick(frameDt: number, objects: number, drawCalls: number): void;
    dispose(): void;
}
