// src/modules/ecs.ts
function e(e) {
	if (!e.trim()) throw TypeError("Component name must not be empty.");
	return Object.freeze({ name: e });
}
var t = class {
	nextEntity = 1;
	alive = /* @__PURE__ */ new Set();
	stores = /* @__PURE__ */ new Map();
	systems = [];
	nextSystemOrder = 0;
	get entityCount() {
		return this.alive.size;
	}
	get systemCount() {
		return this.systems.length;
	}
	createEntity() {
		if (!Number.isSafeInteger(this.nextEntity)) throw RangeError("Entity ID space exhausted.");
		let e = this.nextEntity++;
		return this.alive.add(e), e;
	}
	isAlive(e) {
		return this.alive.has(e);
	}
	destroyEntity(e) {
		if (!this.alive.delete(e)) return !1;
		for (let t of this.stores.values()) t.delete(e);
		return !0;
	}
	addComponent(e, t, n) {
		if (this.assertAlive(e), typeof n != "object" || !n) throw TypeError("Component value must be an object.");
		let r = t, i = this.stores.get(r);
		return i || (i = /* @__PURE__ */ new Map(), this.stores.set(r, i)), i.set(e, n), n;
	}
	getComponent(e, t) {
		if (this.alive.has(e)) return this.stores.get(t)?.get(e);
	}
	hasComponent(e, t) {
		return this.getComponent(e, t) !== void 0;
	}
	removeComponent(e, t) {
		return this.alive.has(e) ? this.stores.get(t)?.delete(e) ?? !1 : !1;
	}
	query(...e) {
		if (e.length === 0) return [...this.alive];
		let t = e.map((e) => this.stores.get(e));
		if (t.some((e) => !e)) return [];
		t.sort((e, t) => e.size - t.size);
		let n = t[0], r = [];
		for (let e of n.keys()) this.alive.has(e) && t.every((t) => t.has(e)) && r.push(e);
		return r;
	}
	addSystem(e, t = 0) {
		if (!Number.isFinite(t)) throw RangeError("System priority must be finite.");
		let n = {
			system: e,
			priority: t,
			order: this.nextSystemOrder++
		};
		return this.systems.push(n), this.systems.sort((e, t) => e.priority - t.priority || e.order - t.order), () => {
			let e = this.systems.indexOf(n);
			e >= 0 && this.systems.splice(e, 1);
		};
	}
	update(e) {
		if (!Number.isFinite(e) || e < 0) throw RangeError("ECS delta must be finite and non-negative.");
		for (let { system: t } of [...this.systems]) this.systems.some((e) => e.system === t) && t.update(this, e);
	}
	clear() {
		this.alive.clear();
		for (let e of this.stores.values()) e.clear();
	}
	assertAlive(e) {
		if (!this.alive.has(e)) throw Error(`Entity ${e} is not alive in this world.`);
	}
};
export { t as ECSWorld, e as defineComponent };

//# sourceMappingURL=ecs.js.map