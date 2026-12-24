// Small on-screen stats overlay: frame rate, frame time, object count, draw calls,
// live particles and GPU pass time (when the device supports timestamps).

export class Stats {
  fps = 0;
  frameMs = 0;
  objects = 0;
  drawCalls = 0;
  particles = 0;
  gpuMs = 0;
  cpuMs = 0;
  gpuCullMs = 0;
  gpuShadowMs = 0;
  gpuMainMs = 0;
  batches = 0;
  instances = 0;
  private el: HTMLDivElement | null = null;
  private frames = 0;
  private acc = 0;
  private gpuAcc = 0;
  private gpuN = 0;
  private cpuAcc = 0;
  private gpuCullAcc = 0;
  private gpuShadowAcc = 0;
  private gpuMainAcc = 0;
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

  tick(
    frameDt: number,
    objects: number,
    drawCalls: number,
    particles = 0,
    gpuMs = 0,
    cpuMs = 0,
    gpuCullMs = 0,
    gpuShadowMs = 0,
    gpuMainMs = 0,
    batches = 0,
    instances = 0,
  ): void {
    this.frames++;
    this.acc += frameDt;
    this.cpuAcc += cpuMs;
    this.gpuCullAcc += gpuCullMs;
    this.gpuShadowAcc += gpuShadowMs;
    this.gpuMainAcc += gpuMainMs;
    if (gpuMs > 0) {
      this.gpuAcc += gpuMs;
      this.gpuN++;
    }
    if (this.acc < 0.5) return;
    this.fps = this.frames / this.acc;
    this.frameMs = (this.acc / this.frames) * 1000;
    this.objects = objects;
    this.drawCalls = drawCalls;
    this.particles = particles;
    this.gpuMs = this.gpuN > 0 ? this.gpuAcc / this.gpuN : 0;
    this.cpuMs = this.frames > 0 ? this.cpuAcc / this.frames : 0;
    this.gpuCullMs = this.frames > 0 ? this.gpuCullAcc / this.frames : 0;
    this.gpuShadowMs = this.frames > 0 ? this.gpuShadowAcc / this.frames : 0;
    this.gpuMainMs = this.frames > 0 ? this.gpuMainAcc / this.frames : 0;
    this.batches = batches;
    this.instances = instances;
    this.frames = 0;
    this.acc = 0;
    this.gpuAcc = 0;
    this.gpuN = 0;
    this.cpuAcc = 0;
    this.gpuCullAcc = 0;
    this.gpuShadowAcc = 0;
    this.gpuMainAcc = 0;
    if (this.el) {
      let text = `${this.fps.toFixed(0)} FPS · ${this.frameMs.toFixed(1)} ms · CPU ${this.cpuMs.toFixed(1)} ms · ${this.objects} objects · ${this.drawCalls} draws`;
      if (this.batches > 0) text += ` · ${this.batches} batches / ${this.instances} instances`;
      if (this.particles > 0) text += ` · ${this.particles} particles`;
      if (this.gpuMs > 0) text += ` · GPU ${this.gpuMs.toFixed(2)} ms (cull ${this.gpuCullMs.toFixed(2)} / shadow ${this.gpuShadowMs.toFixed(2)} / main ${this.gpuMainMs.toFixed(2)})`;
      this.el.textContent = text;
    }
  }

  dispose(): void {
    this.el?.remove();
    this.el = null;
    this.visible = false;
  }
}
