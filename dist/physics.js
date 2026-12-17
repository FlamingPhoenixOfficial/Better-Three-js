// src/modules/physics.ts
function e(e, t, n) {
	return e < t ? t : e > n ? n : e;
}
function t(t, n, r, i) {
	let a = e(t, i.x - i.halfW, i.x + i.halfW), o = e(n, i.z - i.halfD, i.z + i.halfD), s = t - a, c = n - o, l = s * s + c * c;
	if (l >= r * r) return null;
	if (l > 1e-10) {
		let e = Math.sqrt(l), i = (r - e) / e;
		return [t + s * i, n + c * i];
	}
	let u = t - (i.x - i.halfW), d = i.x + i.halfW - t, f = n - (i.z - i.halfD), p = i.z + i.halfD - n, m = Math.min(u, d, f, p);
	return m === u ? [i.x - i.halfW - r, n] : m === d ? [i.x + i.halfW + r, n] : m === f ? [t, i.z - i.halfD - r] : [t, i.z + i.halfD + r];
}
function n(e, n, r, i) {
	let a = !1;
	for (let o = 0; o < 2; o++) for (let o of i) {
		let i = t(e, n, r, o);
		i && (e = i[0], n = i[1], a = !0);
	}
	return {
		x: e,
		z: n,
		hit: a
	};
}
function r(e, t, r, i, a, o) {
	return n(e + r, t + i, a, o);
}
function i(e, t, n, r, i, a, o, s) {
	return Math.abs(e - i) < n + o && Math.abs(t - a) < r + s;
}
function a(e, t, n, r, i, a) {
	let o = e - r, s = t - i, c = n + a;
	return o * o + s * s < c * c;
}
function o(e, t, n, r) {
	let i = e[0] - n[0], a = e[1] - n[1], o = e[2] - n[2], s = t + r;
	return i * i + a * a + o * o < s * s;
}
function s(e, t, n, r) {
	return Math.hypot(e - n, t - r);
}
export { i as boxesOverlap, t as circleVsBox, a as circlesOverlap, s as distance2D, r as moveCircle, n as resolveCircle, o as spheresOverlap };

//# sourceMappingURL=physics.js.map