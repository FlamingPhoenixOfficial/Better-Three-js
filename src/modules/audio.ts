// Optional module: small Web Audio helper. Play sound files, or make quick tones.

export interface SoundOptions {
  volume?: number;
  loop?: boolean;
  rate?: number;
}

export interface Sound {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  stop(): void;
}

export class AudioEngine {
  volume = 0.8;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();

  /** Call from a click or key event to unlock audio on browsers that need it. */
  resume(): void {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume();
  }

  /** Play a short generated tone. Good for pickups and UI sounds with no asset files. */
  tone(
    freq = 440, duration = 0.12, type: OscillatorType = 'sine', volume = 0.25, slideTo?: number,
  ): void {
    const ctx = this.ensure();
    this.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + duration);
    g.gain.setValueAtTime(volume * this.volume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.master!);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Load and decode a sound file. The result is cached per URL. */
  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const ctx = this.ensure();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load sound "${url}" (${res.status}).`);
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    this.buffers.set(url, buffer);
    return buffer;
  }

  /** Play a decoded sound buffer. */
  play(buffer: AudioBuffer, opts: SoundOptions = {}): Sound {
    const ctx = this.ensure();
    this.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = !!opts.loop;
    src.playbackRate.value = opts.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = (opts.volume ?? 1) * this.volume;
    src.connect(gain);
    gain.connect(this.master!);
    src.start();
    return {
      source: src,
      gain,
      stop: () => {
        try { src.stop(); } catch { /* already stopped */ }
      },
    };
  }

  /** Load (once) and play a sound file by URL. */
  async playUrl(url: string, opts: SoundOptions = {}): Promise<Sound> {
    return this.play(await this.load(url), opts);
  }

  close(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.buffers.clear();
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }
}

export function createAudio(): AudioEngine {
  return new AudioEngine();
}
