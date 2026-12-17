// src/modules/save.ts
function e(e) {
	try {
		return e?.storage ?? globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
function t(e, t) {
	return `${t?.prefix ?? "better-three-js:"}${e}`;
}
function n(n, r, i) {
	let a = e(i);
	if (!a) return !1;
	try {
		return a.setItem(t(n, i), JSON.stringify(r)), !0;
	} catch {
		return !1;
	}
}
function r(n, r, i) {
	let a = e(i);
	if (!a) return r;
	try {
		let e = a.getItem(t(n, i));
		return e === null ? r : JSON.parse(e);
	} catch {
		return r;
	}
}
function i(n, r) {
	let i = e(r);
	try {
		i?.removeItem(t(n, r));
	} catch {}
}
function a(n, r) {
	let i = e(r);
	try {
		return !!i && i.getItem(t(n, r)) !== null;
	} catch {
		return !1;
	}
}
export { a as has, r as load, i as remove, n as save };

//# sourceMappingURL=save.js.map