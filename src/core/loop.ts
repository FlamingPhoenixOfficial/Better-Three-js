// Game loop: a fixed step for game logic, one draw per screen frame.
// By default frames follow requestAnimationFrame (the display refresh). With
// `uncapped: true` the next frame starts as soon as the GPU finishes the last
// one, so stats show real throughput instead of a fixed 60 FPS. Uncapped frames
// pause while the page is hidden and resume when it becomes visible again.

export interface LoopOptions {
  /** Do not wait for the display refresh; run as fast as the GPU completes frames. */
  uncapped?: boolean;
  /** Optional GPU wait used by uncapped mode to pace frames. */
  wait?: () => Promise<unknown>;
}

export class Loop {
  private raf = 0;
  private last = 0;
  private acc = 0;
  private running = false;
  private readonly uncapped: boolean;
  private readonly wait?: () => Promise<unknown>;
  private channel: MessageChannel | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hidden = false;
  private listening = false;
  private queued = false;
  private busy = false;

  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (frameDt: number) => void,
    private readonly step: number,
    options: LoopOptions = {},
  ) {
    this.uncapped = options.uncapped ?? false;
    this.wait = options.wait;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.acc = 0;
    if (!this.uncapped) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    if (typeof document !== 'undefined' && !this.listening) {
      this.hidden = document.hidden;
      document.addEventListener('visibilitychange', this.onVisibility);
      this.listening = true;
    }
    if (!this.hidden) this.schedule();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.queued = false;
    cancelAnimationFrame(this.raf);
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.listening && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.listening = false;
    }
  }

  /** Stop the loop and close the uncapped message channel. */
  dispose(): void {
    this.stop();
    if (this.channel) {
      this.channel.port1.onmessage = null;
      this.channel.port1.close();
      this.channel.port2.close();
      this.channel = null;
    }
    this.queued = false;
    this.busy = false;
  }

  private readonly onVisibility = (): void => {
    if (typeof document === 'undefined') return;
    const wasHidden = this.hidden;
    this.hidden = document.hidden;
    if (this.hidden || !this.running) return;
    if (wasHidden) {
      // Resume: restart timing so the hidden time is not counted as one frame.
      this.last = performance.now();
      this.acc = 0;
    }
    if (!this.busy) this.schedule();
  };

  private schedule(): void {
    if (this.queued || !this.running || this.hidden) return;
    this.queued = true;
    if (this.channel) {
      this.channel.port2.postMessage(0);
      return;
    }
    if (typeof MessageChannel !== 'undefined') {
      this.channel = new MessageChannel();
      this.channel.port1.onmessage = () => { void this.uncappedFrame(); };
      this.channel.port2.postMessage(0);
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.uncappedFrame();
    }, 0);
  }

  private async uncappedFrame(): Promise<void> {
    this.queued = false;
    if (!this.running || this.hidden) return;
    this.busy = true;
    this.advance(performance.now());
    if (this.wait) {
      try {
        await this.wait();
      } catch {
        // Device lost or destroyed: stop instead of spinning on a broken queue.
        this.busy = false;
        this.running = false;
        return;
      }
    }
    this.busy = false;
    if (this.running && !this.hidden) this.schedule();
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    this.advance(now);
  };

  private advance(now: number): void {
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.25) dt = 0.25;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= this.step && steps < 8) {
      this.update(this.step);
      this.acc -= this.step;
      steps++;
    }
    if (steps === 8) this.acc = 0;
    this.render(dt);
  }
}
