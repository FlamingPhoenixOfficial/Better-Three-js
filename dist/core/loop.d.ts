export declare class Loop {
    private readonly update;
    private readonly render;
    private readonly step;
    private raf;
    private last;
    private acc;
    private running;
    constructor(update: (dt: number) => void, render: (frameDt: number) => void, step: number);
    get isRunning(): boolean;
    start(): void;
    stop(): void;
    private readonly frame;
}
