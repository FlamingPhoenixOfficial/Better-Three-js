// src/modules/spatial.ts
function e(e) {
	return e.length === 3 && e.every(Number.isFinite);
}
function t(t, n, r, i) {
	return [
		t,
		n,
		r,
		i
	].every(e) ? t[0] <= i[0] && n[0] >= r[0] && t[1] <= i[1] && n[1] >= r[1] && t[2] <= i[2] && n[2] >= r[2] : !1;
}
function n(t, n, r) {
	return [
		t,
		n,
		r
	].every(e) ? t[0] >= n[0] && t[0] <= r[0] && t[1] >= n[1] && t[1] <= r[1] && t[2] >= n[2] && t[2] <= r[2] : !1;
}
function r(t, n, r, i, a = 1e400) {
	if (![
		t,
		n,
		r,
		i
	].every(e) || Number.isNaN(a) || a < 0 || n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-20) return null;
	for (let e = 0; e < 3; e++) if (r[e] > i[e]) return null;
	let o = 0, s = a;
	for (let e = 0; e < 3; e++) {
		let a = t[e], c = n[e];
		if (Math.abs(c) < 1e-12) {
			if (a < r[e] || a > i[e]) return null;
			continue;
		}
		let l = (r[e] - a) / c, u = (i[e] - a) / c;
		if (l > u && ([l, u] = [u, l]), o = Math.max(o, l), s = Math.min(s, u), o > s) return null;
	}
	return !Number.isFinite(o) || o > a ? null : {
		distance: o,
		point: [
			t[0] + n[0] * o,
			t[1] + n[1] * o,
			t[2] + n[2] * o
		]
	};
}
function i(t, n, r, i, a = 1e400) {
	if (![
		t,
		n,
		r
	].every(e) || !Number.isFinite(i) || i < 0 || Number.isNaN(a) || a < 0) return null;
	let o = t[0] - r[0], s = t[1] - r[1], c = t[2] - r[2], l = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
	if (l < 1e-20) return null;
	let u = o * n[0] + s * n[1] + c * n[2], d = o * o + s * s + c * c - i * i, f = u * u - l * d;
	if (f < 0) return null;
	let p = Math.sqrt(f), m = (-u - p) / l;
	return m < 0 && (m = (-u + p) / l), m < 0 || m > a ? null : {
		distance: m,
		point: [
			t[0] + n[0] * m,
			t[1] + n[1] * m,
			t[2] + n[2] * m
		]
	};
}
export { t as aabbOverlap3D, n as pointInAabb3D, r as raycastAabb, i as raycastSphere };

//# sourceMappingURL=spatial.js.map