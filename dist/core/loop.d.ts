export interface LoopOptions {
    /** Do not wait for the display refresh; run as fast as the GPU completes frames. */
    uncapped?: boolean;
    /** Optional GPU wait used by uncapped mode to pace frames. */
    wait?: () => Promise<unknown>;
}
export declare class Loop {
    private readonly update;
    private readonly render;
    private readonly step;
    private raf;
    private last;
    private acc;
    private running;
    private readonly uncapped;
    private readonly wait?;
    private channel;
    private timer;
    private hidden;
    private listening;
    private queued;
    private busy;
    constructor(update: (dt: number) => void, render: (frameDt: number) => void, step: number, options?: LoopOptions);
    get isRunning(): boolean;
    start(): void;
    stop(): void;
    /** Stop the loop and close the uncapped message channel. */
    dispose(): void;
    private readonly onVisibility;
    private schedule;
    private uncappedFrame;
    private readonly frame;
    private advance;
}
