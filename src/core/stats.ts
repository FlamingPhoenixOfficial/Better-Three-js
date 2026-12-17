// Small on-screen stats overlay: frame rate, frame time, object count, draw calls.

export class Stats {
  fps = 0;
  frameMs = 0;
  objects = 0;
  drawCalls = 0;
  private el: HTMLDivElement | null = null;
  private frames = 0;
  private acc = 0;
  private visible = false;

  get shown(): boolean {
    return this.visible;
  }

  show(): void {
    if (!this.el) {
      const el = document.createElement('div');
      el.style.cssText = [
        'position:fixed', 'top:10px', 'left:10px', 'z-index:40',
        'padding:6px 10px', 'border-radius:6px',
        'font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace',
        'color:#e8eef8', 'background:rgba(10,14,22,0.72)', 'pointer-events:none',
        'white-space:nowrap',
      ].join(';');
      el.textContent = 'measuring...';
      document.body.appendChild(el);
      this.el = el;
    }
    this.el.style.display = 'block';
    this.visible = true;
  }

  hide(): void {
    if (this.el) this.el.style.display = 'none';
    this.visible = false;
  }

  toggle(): void {
    if (this.visible) this.hide();
    else this.show();
  }

  tick(frameDt: number, objects: number, drawCalls: number): void {
    this.frames++;
    this.acc += frameDt;
    if (this.acc < 0.5) return;
    this.fps = this.frames / this.acc;
    this.frameMs = (this.acc / this.frames) * 1000;
    this.objects = objects;
    this.drawCalls = drawCalls;
    this.frames = 0;
    this.acc = 0;
    if (this.el) {
      this.el.textContent =
        `${this.fps.toFixed(0)} FPS · ${this.frameMs.toFixed(1)} ms · ${this.objects} objects · ${this.drawCalls} draw calls`;
    }
  }

  dispose(): void {
    this.el?.remove();
    this.el = null;
    this.visible = false;
  }
}
