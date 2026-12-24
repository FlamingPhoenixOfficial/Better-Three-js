// src/modules/collision.ts
var e = 0xffffffff;
function t(e) {
	return Array.isArray(e) && e.length === 3 && e.every(Number.isFinite);
}
function n(t) {
	return Number.isInteger(t) && t >= 0 && t <= e;
}
function r(e) {
	return e.type === "sphere" ? {
		type: "sphere",
		radius: e.radius
	} : {
		type: "box",
		halfExtents: [...e.halfExtents]
	};
}
function i(e) {
	if (!e || typeof e != "object") throw TypeError("Collider shape is required.");
	if (e.type === "sphere") {
		if (!Number.isFinite(e.radius) || e.radius <= 0) throw RangeError("Sphere radius must be positive and finite.");
	} else if (e.type === "box") {
		if (!t(e.halfExtents) || e.halfExtents.some((e) => e <= 0)) throw RangeError("Box half-extents must be positive finite values.");
	} else throw TypeError("Unsupported collider shape.");
}
function a(e) {
	return {
		id: e.id,
		position: [...e.position],
		shape: r(e.shape),
		layer: e.layer,
		mask: e.mask,
		userData: e.userData
	};
}
function o(e, t, n) {
	return Math.hypot(e, t, n);
}
function s(e, t) {
	let n = t.position[0] - e.position[0], r = t.position[1] - e.position[1], i = t.position[2] - e.position[2], a = o(n, r, i), s = e.shape.radius + t.shape.radius;
	if (a > s) return null;
	let c = a > 1e-12 ? [
		n / a,
		r / a,
		i / a
	] : [
		1,
		0,
		0
	], l = [
		e.position[0] + c[0] * (e.shape.radius - Math.max(0, s - a) * .5),
		e.position[1] + c[1] * (e.shape.radius - Math.max(0, s - a) * .5),
		e.position[2] + c[2] * (e.shape.radius - Math.max(0, s - a) * .5)
	];
	return {
		colliderA: e.id,
		colliderB: t.id,
		normal: c,
		point: l,
		penetration: s - a
	};
}
function c(e, t) {
	let n = e.shape.halfExtents, r = t.shape.halfExtents, i = [
		t.position[0] - e.position[0],
		t.position[1] - e.position[1],
		t.position[2] - e.position[2]
	], a = [
		0,
		1,
		2
	].map((e) => n[e] + r[e] - Math.abs(i[e]));
	if (a.some((e) => e < 0)) return null;
	let o = 0;
	a[1] < a[o] && (o = 1), a[2] < a[o] && (o = 2);
	let s = [
		0,
		0,
		0
	];
	s[o] = i[o] < 0 ? -1 : 1;
	let c = [
		0,
		1,
		2
	].map((n) => (e.position[n] + t.position[n]) * .5);
	return c[o] = e.position[o] + s[o] * n[o], {
		colliderA: e.id,
		colliderB: t.id,
		normal: s,
		point: c,
		penetration: a[o]
	};
}
function l(e, t) {
	let n = e.shape.radius, r = t.shape.halfExtents, i = [
		0,
		1,
		2
	].map((n) => Math.max(t.position[n] - r[n], Math.min(e.position[n], t.position[n] + r[n]))), a = [
		i[0] - e.position[0],
		i[1] - e.position[1],
		i[2] - e.position[2]
	], s = o(a[0], a[1], a[2]), c, l, u;
	if (s > 1e-12) {
		if (s > n) return null;
		c = a.map((e) => e / s), l = n - s, u = i;
	} else {
		let i = [
			0,
			1,
			2
		].flatMap((n) => [{
			axis: n,
			sign: -1,
			distance: e.position[n] - (t.position[n] - r[n])
		}, {
			axis: n,
			sign: 1,
			distance: t.position[n] + r[n] - e.position[n]
		}]);
		i.sort((e, t) => e.distance - t.distance);
		let a = i[0];
		c = [
			0,
			0,
			0
		], c[a.axis] = -a.sign, l = n + a.distance, u = [...e.position], u[a.axis] = t.position[a.axis] + a.sign * r[a.axis];
	}
	return {
		colliderA: e.id,
		colliderB: t.id,
		normal: c,
		point: u,
		penetration: l
	};
}
function u(e, t) {
	if ((e.mask & t.layer) === 0 || (t.mask & e.layer) === 0) return null;
	if (e.shape.type === "sphere" && t.shape.type === "sphere") return s(e, t);
	if (e.shape.type === "box" && t.shape.type === "box") return c(e, t);
	if (e.shape.type === "sphere") return l(e, t);
	let n = l(t, e);
	return n ? {
		colliderA: e.id,
		colliderB: t.id,
		normal: [
			-n.normal[0],
			-n.normal[1],
			-n.normal[2]
		],
		point: n.point,
		penetration: n.penetration
	} : null;
}
var d = class {
	nextId = 1;
	colliders = /* @__PURE__ */ new Map();
	get size() {
		return this.colliders.size;
	}
	add(a) {
		if (!t(a.position)) throw TypeError("Collider position must contain three finite numbers.");
		i(a.shape);
		let o = a.layer ?? 1, s = a.mask ?? e;
		if (!n(o) || !n(s)) throw RangeError("Collision layer and mask must be unsigned 32-bit integers.");
		if (!Number.isSafeInteger(this.nextId)) throw RangeError("Collider ID space exhausted.");
		let c = this.nextId++;
		return this.colliders.set(c, {
			id: c,
			position: [...a.position],
			shape: r(a.shape),
			layer: o,
			mask: s,
			userData: a.userData
		}), c;
	}
	remove(e) {
		return this.colliders.delete(e);
	}
	get(e) {
		let t = this.colliders.get(e);
		return t ? a(t) : void 0;
	}
	setPosition(e, n) {
		if (!t(n)) throw TypeError("Collider position must contain three finite numbers.");
		let r = this.require(e);
		r.position = [...n];
	}
	setShape(e, t) {
		i(t), this.require(e).shape = r(t);
	}
	setFilter(e, t, r) {
		if (!n(t) || !n(r)) throw RangeError("Collision layer and mask must be unsigned 32-bit integers.");
		let i = this.require(e);
		i.layer = t, i.mask = r;
	}
	detect() {
		let e = [...this.colliders.values()], t = [];
		for (let n = 0; n < e.length; n++) for (let r = n + 1; r < e.length; r++) {
			let i = u(e[n], e[r]);
			i && t.push(i);
		}
		return t;
	}
	clear() {
		this.colliders.clear();
	}
	require(e) {
		let t = this.colliders.get(e);
		if (!t) throw Error(`Unknown collider ID: ${e}`);
		return t;
	}
};
export { d as CollisionWorld3D };

//# sourceMappingURL=collision.js.map