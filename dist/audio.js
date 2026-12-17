// src/modules/audio.ts
var e = class {
	volume = .8;
	ctx = null;
	master = null;
	buffers = /* @__PURE__ */ new Map();
	resume() {
		let e = this.ensure();
		e.state === "suspended" && e.resume();
	}
	tone(e = 440, t = .12, n = "sine", r = .25, i) {
		let a = this.ensure();
		this.resume();
		let o = a.currentTime, s = a.createOscillator(), c = a.createGain();
		s.type = n, s.frequency.setValueAtTime(e, o), i !== void 0 && s.frequency.exponentialRampToValueAtTime(Math.max(1, i), o + t), c.gain.setValueAtTime(r * this.volume, o), c.gain.exponentialRampToValueAtTime(1e-4, o + t), s.connect(c), c.connect(this.master), s.start(o), s.stop(o + t + .02);
	}
	async load(e) {
		let t = this.buffers.get(e);
		if (t) return t;
		let n = this.ensure(), r = await fetch(e);
		if (!r.ok) throw Error(`Could not load sound "${e}" (${r.status}).`);
		let i = await n.decodeAudioData(await r.arrayBuffer());
		return this.buffers.set(e, i), i;
	}
	play(e, t = {}) {
		let n = this.ensure();
		this.resume();
		let r = n.createBufferSource();
		r.buffer = e, r.loop = !!t.loop, r.playbackRate.value = t.rate ?? 1;
		let i = n.createGain();
		return i.gain.value = (t.volume ?? 1) * this.volume, r.connect(i), i.connect(this.master), r.start(), {
			source: r,
			gain: i,
			stop: () => {
				try {
					r.stop();
				} catch {}
			}
		};
	}
	async playUrl(e, t = {}) {
		return this.play(await this.load(e), t);
	}
	close() {
		this.ctx?.close(), this.ctx = null, this.master = null, this.buffers.clear();
	}
	ensure() {
		return this.ctx || (this.ctx = new AudioContext(), this.master = this.ctx.createGain(), this.master.gain.value = this.volume, this.master.connect(this.ctx.destination)), this.ctx;
	}
};
function t() {
	return new e();
}
export { e as AudioEngine, t as createAudio };

//# sourceMappingURL=audio.js.map