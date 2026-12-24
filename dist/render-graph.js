// src/modules/render-graph.ts
function e(e) {
	let t = { ...e };
	return delete t.label, JSON.stringify(t);
}
var t = class {
	nextResourceId = 1;
	resources = /* @__PURE__ */ new Map();
	passes = [];
	passNames = /* @__PURE__ */ new Set();
	createTexture(e) {
		if (!e || !e.format || !e.size) throw TypeError("A graph texture requires a size and format.");
		let t = Object.freeze({
			id: this.nextResourceId++,
			label: e.label ?? `graph-texture-${this.nextResourceId - 1}`
		});
		return this.resources.set(t.id, {
			handle: t,
			descriptor: { ...e }
		}), t;
	}
	importTexture(e, t = "imported-texture") {
		if (!e) throw TypeError("An imported graph texture is required.");
		let n = Object.freeze({
			id: this.nextResourceId++,
			label: t
		});
		return this.resources.set(n.id, {
			handle: n,
			imported: e
		}), n;
	}
	addPass(e) {
		if (!e || !e.name?.trim()) throw TypeError("A render graph pass needs a name.");
		if (this.passNames.has(e.name)) throw Error(`Duplicate render graph pass "${e.name}".`);
		if (typeof e.execute != "function") throw TypeError(`Pass "${e.name}" needs an execute callback.`);
		let t = e.reads ?? [], n = e.writes ?? [], r = new Set(t.map((e) => e.id));
		for (let r of [...t, ...n]) if (!this.resources.has(r.id)) throw Error(`Pass "${e.name}" references an unknown texture.`);
		for (let t of n) if (r.has(t.id)) throw Error(`Pass "${e.name}" cannot read and write the same texture; use ping-pong resources.`);
		return this.passNames.add(e.name), this.passes.push({
			...e,
			index: this.passes.length
		}), this;
	}
	compile(t) {
		let r = /* @__PURE__ */ new Map();
		for (let e of this.passes) for (let t of e.writes ?? []) {
			if (r.has(t.id)) throw Error(`Texture "${t.label}" has multiple writers; use a new texture handle for each graph output.`);
			r.set(t.id, e.index);
		}
		let i = this.passes.map(() => /* @__PURE__ */ new Set());
		for (let e of this.passes) {
			for (let t of e.after ?? []) {
				let n = this.passes.find((e) => e.name === t);
				if (!n) throw Error(`Pass "${e.name}" depends on unknown pass "${t}".`);
				if (n.index === e.index) throw Error(`Pass "${e.name}" cannot depend on itself.`);
				i[e.index].add(n.index);
			}
			for (let t of e.reads ?? []) {
				let n = r.get(t.id), a = this.resources.get(t.id);
				if (n === void 0 && !a.imported) throw Error(`Transient texture "${t.label}" is read but never written.`);
				if (n !== void 0) {
					if (n === e.index) throw Error(`Pass "${e.name}" cannot read its own output "${t.label}".`);
					i[e.index].add(n);
				}
			}
		}
		let a = this.passes.map(() => []), o = i.map((e) => e.size);
		for (let e = 0; e < i.length; e++) for (let t of i[e]) a[t].push(e);
		let s = [];
		for (let e = 0; e < o.length; e++) o[e] === 0 && s.push(e);
		let c = [];
		for (; s.length;) {
			s.sort((e, t) => e - t);
			let e = s.shift();
			c.push(e);
			for (let t of a[e]) o[t]--, o[t] === 0 && s.push(t);
		}
		if (c.length !== this.passes.length) {
			let e = this.passes.filter((e) => o[e.index] > 0).map((e) => e.name);
			throw Error(`Render graph contains a dependency cycle: ${e.join(", ")}.`);
		}
		let l = c.map((e) => this.passes[e]), u = /* @__PURE__ */ new Map();
		c.forEach((e, t) => u.set(e, t));
		let d = /* @__PURE__ */ new Map();
		for (let e of l) {
			let t = u.get(e.index);
			for (let n of [...e.reads ?? [], ...e.writes ?? []]) {
				let e = d.get(n.id);
				e ? e.last = t : d.set(n.id, {
					first: t,
					last: t
				});
			}
		}
		let f = /* @__PURE__ */ new Map(), p = [];
		for (let [n, r] of [...d.entries()].sort((e, t) => e[1].first - t[1].first)) {
			let i = this.resources.get(n);
			if (i.imported) {
				f.set(n, i.imported);
				continue;
			}
			let a = i.descriptor, o = e(a), s = p.find((e) => e.key === o && e.lastUse < r.first);
			if (s) s.lastUse = r.last;
			else {
				let e = t.createTexture({
					...a,
					label: a.label ?? i.handle.label
				});
				s = {
					key: o,
					lastUse: r.last,
					texture: e
				}, p.push(s);
			}
			f.set(n, s.texture);
		}
		return new n(t, l, f, p.map((e) => e.texture));
	}
}, n = class {
	device;
	passes;
	textures;
	ownedTextures;
	passNames;
	transientTextureCount;
	disposed = !1;
	constructor(e, t, n, r) {
		this.device = e, this.passes = t, this.textures = n, this.ownedTextures = r, this.passNames = Object.freeze(t.map((e) => e.name)), this.transientTextureCount = r.length;
	}
	texture(e) {
		let t = this.textures.get(e.id);
		if (!t) throw Error(`Texture "${e.label}" has no allocated lifetime in this graph.`);
		return t;
	}
	encode(e) {
		if (this.disposed) throw Error("Cannot encode a disposed render graph.");
		for (let t of this.passes) t.execute({
			device: this.device,
			encoder: e,
			texture: (e) => this.texture(e)
		});
	}
	destroy() {
		if (!this.disposed) {
			this.disposed = !0;
			for (let e of this.ownedTextures) e.destroy();
		}
	}
};
export { n as CompiledRenderGraph, t as RenderGraph };

//# sourceMappingURL=render-graph.js.map