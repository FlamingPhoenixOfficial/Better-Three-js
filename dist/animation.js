// src/modules/animation.ts
var e = {
	linear: (e) => e,
	inQuad: (e) => e * e,
	outQuad: (e) => e * (2 - e),
	inOutQuad: (e) => e < .5 ? 2 * e * e : 1 - (-2 * e + 2) ** 2 / 2,
	inCubic: (e) => e * e * e,
	outCubic: (e) => 1 - (1 - e) ** 3,
	inOutCubic: (e) => e < .5 ? 4 * e * e * e : 1 - (-2 * e + 2) ** 3 / 2,
	outElastic: (e) => e === 0 || e === 1 ? e : 2 ** (-10 * e) * Math.sin((e * 10 - .75) * (2 * Math.PI) / 3) + 1
}, t = class {
	target;
	options;
	from;
	to;
	elapsed = 0;
	completed = !1;
	cancelled = !1;
	constructor(e, t, n) {
		if (!Number.isFinite(n.duration) || n.duration <= 0) throw RangeError("Tween duration must be a finite number greater than zero.");
		if (n.delay !== void 0 && (!Number.isFinite(n.delay) || n.delay < 0)) throw RangeError("Tween delay must be a finite, non-negative number.");
		if (n.repeat !== void 0 && (!Number.isInteger(n.repeat) || n.repeat < 0)) throw RangeError("Tween repeat must be a non-negative integer.");
		let r = Object.keys(t);
		if (r.length === 0) throw Error("A tween needs at least one destination property.");
		for (let n of r) if (!Number.isFinite(e[n]) || !Number.isFinite(t[n])) throw TypeError(`Tween property "${n}" must have finite numeric start and end values.`);
		this.target = e, this.options = n, this.from = Object.fromEntries(r.map((t) => [t, e[t]])), this.to = Object.fromEntries(r.map((e) => [e, t[e]]));
	}
	get isComplete() {
		return this.completed;
	}
	get isCancelled() {
		return this.cancelled;
	}
	get isActive() {
		return !this.completed && !this.cancelled;
	}
	cancel() {
		this.cancelled = !0;
	}
	update(e) {
		if (!this.isActive) return !0;
		if (!Number.isFinite(e) || e < 0) throw RangeError("Tween delta must be finite and non-negative.");
		this.elapsed += e;
		let t = this.options.delay ?? 0;
		if (this.elapsed < t) return !1;
		let n = this.elapsed - t, r = this.options.duration, i = 1 + (this.options.repeat ?? 0), a = Math.floor(n / r);
		if (a >= i) return this.apply(this.options.yoyo && (i - 1) % 2 == 1 ? 0 : 1), this.completed = !0, this.options.onUpdate?.(1), this.options.onComplete?.(), !0;
		let o = Math.min(1, (n - a * r) / r), s = this.options.yoyo && a % 2 == 1 ? 1 - o : o;
		return this.apply(s), this.options.onUpdate?.(o), !1;
	}
	apply(t) {
		let n = (this.options.easing ?? e.linear)(t);
		for (let e of Object.keys(this.to)) this.target[e] = this.from[e] + (this.to[e] - this.from[e]) * n;
	}
}, n = class {
	tweens = /* @__PURE__ */ new Set();
	add(e, n, r) {
		let i = new t(e, n, r);
		return this.tweens.add(i), i;
	}
	update(e) {
		for (let t of [...this.tweens]) t.update(e) && this.tweens.delete(t);
	}
	clear() {
		for (let e of this.tweens) e.cancel();
		this.tweens.clear();
	}
	get size() {
		return this.tweens.size;
	}
};
export { t as Tween, n as TweenManager, e as easing };

//# sourceMappingURL=animation.js.map