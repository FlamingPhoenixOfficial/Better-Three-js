// src/modules/scene.ts
var e = "better-three-js-scene", t = {
	maxBytes: 8388608,
	maxDepth: 64,
	maxEntities: 1e5
};
function n(e) {
	if (typeof e != "object" || !e || Array.isArray(e)) return !1;
	let t = Object.getPrototypeOf(e);
	return t === Object.prototype || t === null;
}
function r(e, t, i = 0, a = /* @__PURE__ */ new Set()) {
	if (i > t) throw RangeError("Scene data exceeds the maximum nesting depth.");
	if (e === null || typeof e == "string" || typeof e == "boolean") return e;
	if (typeof e == "number") {
		if (!Number.isFinite(e)) throw TypeError("Scene data cannot contain non-finite numbers.");
		return e;
	}
	if (typeof e != "object") throw TypeError("Scene data must contain only JSON values.");
	if (a.has(e)) throw TypeError("Scene data cannot contain circular references.");
	a.add(e);
	try {
		if (Array.isArray(e)) return e.map((e) => r(e, t, i + 1, a));
		if (!n(e)) throw TypeError("Scene data must use plain objects.");
		let o = {};
		for (let [n, s] of Object.entries(e)) {
			if (n === "__proto__" || n === "prototype" || n === "constructor") throw TypeError("Scene data contains a reserved object key.");
			o[n] = r(s, t, i + 1, a);
		}
		return o;
	} finally {
		a.delete(e);
	}
}
function i(t, r) {
	if (!n(t)) throw TypeError("Scene document must be an object.");
	if (t.format !== e) throw TypeError("Unrecognized scene document format.");
	if (!Number.isInteger(t.version) || t.version < 1) throw RangeError("Scene document version must be a positive integer.");
	if (!Array.isArray(t.entities)) throw TypeError("Scene entities must be an array.");
	if (t.entities.length > r.maxEntities) throw RangeError("Scene contains too many entities.");
	if (t.name !== void 0 && typeof t.name != "string") throw TypeError("Scene name must be a string.");
	if (t.metadata !== void 0 && !n(t.metadata)) throw TypeError("Scene metadata must be an object.");
	let i = /* @__PURE__ */ new Map();
	for (let e of t.entities) {
		if (!n(e) || typeof e.id != "string" || e.id.length === 0) throw TypeError("Every scene entity must have a non-empty string ID.");
		if (i.has(e.id)) throw TypeError("Scene entity IDs must be unique.");
		if (e.name !== void 0 && typeof e.name != "string") throw TypeError("Entity names must be strings.");
		if (e.active !== void 0 && typeof e.active != "boolean") throw TypeError("Entity active flags must be booleans.");
		if (e.parent !== void 0 && e.parent !== null && typeof e.parent != "string") throw TypeError("Entity parent must be a string or null.");
		if (!n(e.components)) throw TypeError("Entity components must be an object.");
		i.set(e.id, e.parent ?? null);
		for (let [t, r] of Object.entries(e.components)) {
			if (!t.trim() || !n(r)) throw TypeError("Component entries must be named objects.");
			if (!Number.isInteger(r.version) || r.version < 1 || !("data" in r)) throw TypeError("Components require a positive version and data value.");
		}
	}
	for (let [e, t] of i) {
		if (t !== null && !i.has(t)) throw TypeError("Scene entity references a missing parent: " + e);
		if (t === e) throw TypeError("An entity cannot be its own parent: " + e);
		let n = /* @__PURE__ */ new Set([e]), r = t;
		for (; r !== null;) {
			if (n.has(r)) throw TypeError("Scene hierarchy contains a parent cycle.");
			n.add(r), r = i.get(r) ?? null;
		}
	}
}
function a(t) {
	return {
		format: e,
		version: 2,
		...t === void 0 ? {} : { name: t },
		entities: []
	};
}
var o = class {
	schemas = /* @__PURE__ */ new Map();
	migrations = /* @__PURE__ */ new Map();
	limits;
	constructor(e = {}) {
		this.limits = {
			...t,
			...e
		};
		for (let [e, t] of Object.entries(this.limits)) if (!Number.isSafeInteger(t) || t <= 0) throw RangeError("Scene limits must be positive safe integers: " + e);
	}
	registerComponent(e, t) {
		if (!e.trim()) throw TypeError("Component type must not be empty.");
		if (!t || !Number.isSafeInteger(t.version) || t.version < 1) throw RangeError("Component version must be a positive integer.");
		if (t.validate !== void 0 && typeof t.validate != "function") throw TypeError("Component validate must be a function.");
		if (t.migrate !== void 0 && typeof t.migrate != "function") throw TypeError("Component migrate must be a function.");
		if (this.schemas.has(e)) throw Error("Component schema already registered: " + e);
		let n = t;
		return this.schemas.set(e, n), () => {
			this.schemas.get(e) === n && this.schemas.delete(e);
		};
	}
	registerMigration(e, t) {
		if (!Number.isSafeInteger(e) || e < 1 || e >= 2) throw RangeError("Migration source version must be older than the current scene version.");
		if (this.migrations.has(e)) throw Error("Scene migration already registered for version " + e);
		if (typeof t != "function") throw TypeError("Scene migration must be a function.");
		return this.migrations.set(e, t), () => {
			this.migrations.get(e) === t && this.migrations.delete(e);
		};
	}
	stringify(e) {
		if (i(e, this.limits), e.version !== 2) throw RangeError("Only current-version scenes can be serialized.");
		let t = JSON.stringify(this.normalize(e, !1));
		if (new TextEncoder().encode(t).byteLength > this.limits.maxBytes) throw RangeError("Serialized scene exceeds the maximum byte size.");
		return t;
	}
	parse(t) {
		if (typeof t != "string") throw TypeError("Scene input must be a JSON string.");
		if (new TextEncoder().encode(t).byteLength > this.limits.maxBytes) throw RangeError("Scene input exceeds the maximum byte size.");
		let r;
		try {
			r = JSON.parse(t);
		} catch {
			throw SyntaxError("Scene input is not valid JSON.");
		}
		if (!n(r)) throw TypeError("Scene document must be an object.");
		let a = r;
		if (a.format !== e) throw TypeError("Unrecognized scene document format.");
		if (!Number.isInteger(a.version) || a.version < 1 || a.version > 2) throw RangeError("Unsupported scene document version: " + String(a.version));
		for (; a.version < 2;) {
			let t = this.migrations.get(a.version);
			if (!t) throw Error("No scene migration registered from version " + a.version);
			let r = a.version;
			if (a = t(a), !n(a) || a.format !== e || !Number.isInteger(a.version)) throw TypeError("Scene migration returned an invalid document.");
			if (a.version <= r || a.version > 2) throw RangeError("Scene migration must advance to a supported newer version.");
		}
		return i(a, this.limits), this.normalize(a, !0);
	}
	normalize(e, t) {
		let n = r(e, this.limits.maxDepth), a = n.entities.map((e) => {
			let n = Object.create(null);
			for (let [i, a] of Object.entries(e.components)) {
				let e = this.schemas.get(i), o = a.data, s = a.version;
				if (e) {
					if (s > e.version) throw RangeError("Component " + i + " is newer than the registered schema.");
					if (s < e.version) {
						if (!t || !e.migrate) throw Error("Component " + i + " needs a migration from version " + s);
						o = e.migrate(o, s), s = e.version;
					}
					if (e.validate && !e.validate(o)) throw TypeError("Invalid data for component " + i + ".");
				}
				n[i] = {
					version: s,
					data: r(o, this.limits.maxDepth)
				};
			}
			return {
				...e,
				components: n
			};
		}), o = {
			...n,
			entities: a
		};
		return i(o, this.limits), o;
	}
};
function s(e) {
	if (e) return e;
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
function c(e, t, n = {}) {
	if (!e) throw TypeError("Scene storage key must not be empty.");
	let r = (n.serializer ?? new o()).stringify(t), i = s(n.storage);
	if (!i) return !1;
	try {
		return i.setItem((n.prefix ?? "better-three-js:scene:") + e, r), !0;
	} catch {
		return !1;
	}
}
function l(e, t = {}) {
	if (!e) throw TypeError("Scene storage key must not be empty.");
	let n = s(t.storage);
	if (!n) return null;
	try {
		let r = n.getItem((t.prefix ?? "better-three-js:scene:") + e);
		return r === null ? null : (t.serializer ?? new o()).parse(r);
	} catch {
		return null;
	}
}
function u(e, t = {}) {
	if (!e) throw TypeError("Scene storage key must not be empty.");
	let n = s(t.storage);
	try {
		n?.removeItem((t.prefix ?? "better-three-js:scene:") + e);
	} catch {}
}
export { o as SceneSerializer, a as createScene, l as loadScene, u as removeScene, c as saveScene };

//# sourceMappingURL=scene.js.map