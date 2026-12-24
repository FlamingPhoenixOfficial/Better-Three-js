// src/modules/pathfinding.ts
var e = class {
	values = [];
	get size() {
		return this.values.length;
	}
	push(e) {
		let t = this.values;
		t.push(e);
		let n = t.length - 1;
		for (; n > 0;) {
			let r = n - 1 >>> 1;
			if (t[r].score <= e.score) break;
			t[n] = t[r], n = r;
		}
		t[n] = e;
	}
	pop() {
		let e = this.values;
		if (e.length === 0) return;
		let t = e[0], n = e.pop();
		if (e.length > 0) {
			let t = 0;
			for (;;) {
				let r = t * 2 + 1, i = r + 1;
				if (r >= e.length) break;
				let a = i < e.length && e[i].score < e[r].score ? i : r;
				if (e[a].score >= n.score) break;
				e[t] = e[a], t = a;
			}
			e[t] = n;
		}
		return t;
	}
}, t = class {
	width;
	height;
	blocked;
	constructor(e, t) {
		if (!Number.isInteger(e) || !Number.isInteger(t) || e <= 0 || t <= 0) throw RangeError("Grid dimensions must be positive integers.");
		if (e * t > 4e6) throw RangeError("Grid is too large (maximum 4 million cells).");
		this.width = e, this.height = t, this.blocked = new Uint8Array(e * t);
	}
	inBounds(e, t) {
		return Number.isInteger(e) && Number.isInteger(t) && e >= 0 && t >= 0 && e < this.width && t < this.height;
	}
	isWalkable(e, t) {
		return this.inBounds(e, t) && this.blocked[t * this.width + e] === 0;
	}
	setWalkable(e, t, n) {
		this.assertBounds(e, t), this.blocked[t * this.width + e] = +!n;
	}
	setBlocked(e, t, n = !0) {
		this.setWalkable(e, t, !n);
	}
	findPath(t, n, r, i, a = {}) {
		if (!this.isWalkable(t, n) || !this.isWalkable(r, i)) return null;
		let o = n * this.width + t, s = i * this.width + r;
		if (o === s) return [{
			x: t,
			y: n
		}];
		let c = a.diagonal ?? !1, l = a.preventCornerCutting ?? !0, u = this.width * this.height, d = new Float64Array(u);
		d.fill(1e400);
		let f = new Int32Array(u);
		f.fill(-1);
		let p = new Uint8Array(u), m = new e(), h = (e, t) => {
			let n = Math.abs(r - e), a = Math.abs(i - t);
			return c ? Math.max(n, a) + (Math.SQRT2 - 1) * Math.min(n, a) : n + a;
		};
		d[o] = 0, m.push({
			index: o,
			score: h(t, n)
		});
		let g = c ? [
			[
				1,
				0,
				1
			],
			[
				-1,
				0,
				1
			],
			[
				0,
				1,
				1
			],
			[
				0,
				-1,
				1
			],
			[
				1,
				1,
				Math.SQRT2
			],
			[
				1,
				-1,
				Math.SQRT2
			],
			[
				-1,
				1,
				Math.SQRT2
			],
			[
				-1,
				-1,
				Math.SQRT2
			]
		] : [
			[
				1,
				0,
				1
			],
			[
				-1,
				0,
				1
			],
			[
				0,
				1,
				1
			],
			[
				0,
				-1,
				1
			]
		];
		for (; m.size > 0;) {
			let e = m.pop().index;
			if (p[e]) continue;
			if (e === s) {
				let e = [], r = s;
				for (; r !== -1 && (e.push({
					x: r % this.width,
					y: Math.floor(r / this.width)
				}), r !== o);) r = f[r];
				return e[e.length - 1].x !== t || e[e.length - 1].y !== n ? null : e.reverse();
			}
			p[e] = 1;
			let r = e % this.width, i = Math.floor(e / this.width);
			for (let [t, n, a] of g) {
				let o = r + t, s = i + n;
				if (!this.isWalkable(o, s) || c && t !== 0 && n !== 0 && l && (!this.isWalkable(r + t, i) || !this.isWalkable(r, i + n))) continue;
				let u = s * this.width + o;
				if (p[u]) continue;
				let g = d[e] + a;
				g >= d[u] || (d[u] = g, f[u] = e, m.push({
					index: u,
					score: g + h(o, s)
				}));
			}
		}
		return null;
	}
	assertBounds(e, t) {
		if (!this.inBounds(e, t)) throw RangeError(`Grid coordinate (${e}, ${t}) is out of bounds.`);
	}
};
export { t as NavigationGrid };

//# sourceMappingURL=pathfinding.js.map