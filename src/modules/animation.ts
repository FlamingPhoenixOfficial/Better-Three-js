/** Lightweight, allocation-conscious property tweens. No renderer or browser dependency. */

export type EasingFn = (t: number) => number;
export type NumericProperties = Record<string, number>;

export const easing = {
  linear: (t: number): number => t,
  inQuad: (t: number): number => t * t,
  outQuad: (t: number): number => t * (2 - t),
  inOutQuad: (t: number): number => t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2,
  inCubic: (t: number): number => t * t * t,
  outCubic: (t: number): number => 1 - (1 - t) ** 3,
  inOutCubic: (t: number): number => t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2,
  outElastic: (t: number): number => t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1,
} satisfies Record<string, EasingFn>;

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

export class Tween {
  readonly target: NumericProperties;
  readonly options: TweenOptions;
  private readonly from: NumericProperties;
  private readonly to: NumericProperties;
  private elapsed = 0;
  private iteration = 0;
  private completed = false;
  private cancelled = false;

  constructor(target: NumericProperties, to: NumericProperties, options: TweenOptions) {
    if (!Number.isFinite(options.duration) || options.duration <= 0) {
      throw new RangeError('Tween duration must be a finite number greater than zero.');
    }
    if (options.delay !== undefined && (!Number.isFinite(options.delay) || options.delay < 0)) {
      throw new RangeError('Tween delay must be a finite, non-negative number.');
    }
    if (options.repeat !== undefined && (!Number.isInteger(options.repeat) || options.repeat < 0)) {
      throw new RangeError('Tween repeat must be a non-negative integer.');
    }
    const keys = Object.keys(to);
    if (keys.length === 0) throw new Error('A tween needs at least one destination property.');
    for (const key of keys) {
      if (!Number.isFinite(target[key]) || !Number.isFinite(to[key])) {
        throw new TypeError(`Tween property "${key}" must have finite numeric start and end values.`);
      }
    }
    this.target = target;
    this.options = options;
    this.from = Object.fromEntries(keys.map((key) => [key, target[key]]));
    this.to = Object.fromEntries(keys.map((key) => [key, to[key]]));
  }

  get isComplete(): boolean { return this.completed; }
  get isCancelled(): boolean { return this.cancelled; }
  get isActive(): boolean { return !this.completed && !this.cancelled; }

  cancel(): void { this.cancelled = true; }

  /** Advance by elapsed seconds. Large deltas safely carry across repeat iterations. */
  update(dt: number): boolean {
    if (!this.isActive) return true;
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Tween delta must be finite and non-negative.');
    this.elapsed += dt;
    const delay = this.options.delay ?? 0;
    if (this.elapsed < delay) return false;
    const activeTime = this.elapsed - delay;
    const duration = this.options.duration;
    const totalIterations = 1 + (this.options.repeat ?? 0);
    const rawIteration = Math.floor(activeTime / duration);
    if (rawIteration >= totalIterations) {
      this.apply(this.options.yoyo && (totalIterations - 1) % 2 === 1 ? 0 : 1);
      this.completed = true;
      this.options.onUpdate?.(1);
      this.options.onComplete?.();
      return true;
    }
    this.iteration = rawIteration;
    const local = Math.min(1, (activeTime - rawIteration * duration) / duration);
    const progress = this.options.yoyo && rawIteration % 2 === 1 ? 1 - local : local;
    this.apply(progress);
    this.options.onUpdate?.(local);
    return false;
  }

  private apply(progress: number): void {
    const eased = (this.options.easing ?? easing.linear)(progress);
    for (const key of Object.keys(this.to)) {
      this.target[key] = this.from[key] + (this.to[key] - this.from[key]) * eased;
    }
  }
}

export class TweenManager {
  private tweens = new Set<Tween>();

  add(target: NumericProperties, to: NumericProperties, options: TweenOptions): Tween {
    const tween = new Tween(target, to, options);
    this.tweens.add(tween);
    return tween;
  }

  update(dt: number): void {
    for (const tween of this.tweens) {
      if (tween.update(dt)) this.tweens.delete(tween);
    }
  }

  clear(): void {
    for (const tween of this.tweens) tween.cancel();
    this.tweens.clear();
  }

  get size(): number { return this.tweens.size; }
}
