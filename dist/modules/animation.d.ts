/** Lightweight, allocation-conscious property tweens. No renderer or browser dependency. */
export type EasingFn = (t: number) => number;
export type NumericProperties = Record<string, number>;
export declare const easing: {
    linear: (t: number) => number;
    inQuad: (t: number) => number;
    outQuad: (t: number) => number;
    inOutQuad: (t: number) => number;
    inCubic: (t: number) => number;
    outCubic: (t: number) => number;
    inOutCubic: (t: number) => number;
    outElastic: (t: number) => number;
};
export interface TweenOptions {
    /** Active animation duration in seconds. Must be greater than zero. */
    duration: number;
    /** Delay before the first iteration, in seconds. */
    delay?: number;
    easing?: EasingFn;
    /** Additional iterations after the first. */
    repeat?: number;
    /** Reverse direction on alternating iterations. */
    yoyo?: boolean;
    onUpdate?: (progress: number) => void;
    onComplete?: () => void;
}
export declare class Tween {
    readonly target: NumericProperties;
    readonly options: TweenOptions;
    private readonly from;
    private readonly to;
    private elapsed;
    private completed;
    private cancelled;
    constructor(target: NumericProperties, to: NumericProperties, options: TweenOptions);
    get isComplete(): boolean;
    get isCancelled(): boolean;
    get isActive(): boolean;
    cancel(): void;
    /** Advance by elapsed seconds. Large deltas safely carry across repeat iterations. */
    update(dt: number): boolean;
    private apply;
}
export declare class TweenManager {
    private tweens;
    add(target: NumericProperties, to: NumericProperties, options: TweenOptions): Tween;
    update(dt: number): void;
    clear(): void;
    get size(): number;
}
