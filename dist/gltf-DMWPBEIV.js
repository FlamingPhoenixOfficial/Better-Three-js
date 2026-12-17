// src/meshes.ts
var e = Object.freeze({
	name: "Cube",
	builtin: "cube"
}), t = Object.freeze({
	name: "Sphere",
	builtin: "sphere"
}), n = Object.freeze({
	name: "Plane",
	builtin: "plane"
});
function r(e, t) {
	return Object.freeze({
		name: e,
		geometry: t
	});
}
function i() {
	let e = [
		[
			[
				1,
				0,
				0
			],
			[
				0,
				0,
				-1
			],
			[
				0,
				1,
				0
			]
		],
		[
			[
				-1,
				0,
				0
			],
			[
				0,
				0,
				1
			],
			[
				0,
				1,
				0
			]
		],
		[
			[
				0,
				1,
				0
			],
			[
				1,
				0,
				0
			],
			[
				0,
				0,
				1
			]
		],
		[
			[
				0,
				-1,
				0
			],
			[
				1,
				0,
				0
			],
			[
				0,
				0,
				-1
			]
		],
		[
			[
				0,
				0,
				1
			],
			[
				1,
				0,
				0
			],
			[
				0,
				1,
				0
			]
		],
		[
			[
				0,
				0,
				-1
			],
			[
				-1,
				0,
				0
			],
			[
				0,
				1,
				0
			]
		]
	], t = [], n = [], r = [
		[
			-1,
			-1,
			0
		],
		[
			1,
			-1,
			1
		],
		[
			1,
			1,
			2
		],
		[
			-1,
			1,
			3
		]
	], i = [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1]
	], a = 0;
	for (let [o, s, c] of e) {
		for (let [e, n] of r) {
			let r = (o[0] + s[0] * e + c[0] * n) * .5, l = (o[1] + s[1] * e + c[1] * n) * .5, u = (o[2] + s[2] * e + c[2] * n) * .5;
			t.push(r, l, u, o[0], o[1], o[2], i[a % 4][0], i[a % 4][1]), a++;
		}
		let e = a - 4;
		n.push(e, e + 1, e + 2, e, e + 2, e + 3);
	}
	return {
		vertices: new Float32Array(t),
		indices: new Uint32Array(n),
		radius: Math.sqrt(3) * .5
	};
}
function a(e = 24, t = 16) {
	let n = [], r = [];
	for (let r = 0; r <= t; r++) {
		let i = r / t * Math.PI, a = Math.cos(i), o = Math.sin(i);
		for (let i = 0; i <= e; i++) {
			let s = i / e * Math.PI * 2, c = Math.cos(s) * o, l = Math.sin(s) * o;
			n.push(c * .5, a * .5, l * .5, c, a, l, i / e, r / t);
		}
	}
	let i = e + 1;
	for (let n = 0; n < t; n++) for (let t = 0; t < e; t++) {
		let e = n * i + t, a = e + i;
		r.push(e, a, e + 1, e + 1, a, a + 1);
	}
	return {
		vertices: new Float32Array(n),
		indices: new Uint32Array(r),
		radius: .5
	};
}
function o() {
	return {
		vertices: new Float32Array([
			-.5,
			0,
			-.5,
			0,
			1,
			0,
			0,
			0,
			.5,
			0,
			-.5,
			0,
			1,
			0,
			1,
			0,
			.5,
			0,
			.5,
			0,
			1,
			0,
			1,
			1,
			-.5,
			0,
			.5,
			0,
			1,
			0,
			0,
			1
		]),
		indices: new Uint32Array([
			0,
			2,
			1,
			0,
			3,
			2
		]),
		radius: Math.SQRT1_2
	};
}
var s = /* @__PURE__ */ new Map();
function c(e) {
	var t, n;
	if (e.geometry) return e.geometry;
	if (e.builtin) return t = e.builtin, (n = s.get(t)) || (n = t === "cube" ? i() : t === "sphere" ? a() : o(), s.set(t, n)), n;
	throw Error(`Mesh "${e.name}" has no geometry.`);
}
// src/gltf.ts
var l = {
	5120: 1,
	5121: 1,
	5122: 2,
	5123: 2,
	5125: 4,
	5126: 4
}, u = {
	SCALAR: 1,
	VEC2: 2,
	VEC3: 3,
	VEC4: 4,
	MAT2: 4,
	MAT3: 9,
	MAT4: 16
};
function d(e) {
	let t = new DataView(e);
	if (t.byteLength >= 12 && t.getUint32(0, !0) === 0x46546c67) {
		let n = 12, r = "", i = null;
		for (; n + 8 <= t.byteLength;) {
			let a = t.getUint32(n, !0), o = t.getUint32(n + 4, !0), s = n + 8;
			o === 0x4e4f534a ? r = new TextDecoder().decode(new Uint8Array(e, s, a)) : o === 5130562 && (i = new Uint8Array(e, s, a)), n = s + a;
		}
		if (!r) throw Error("GLB file has no JSON chunk.");
		return {
			json: JSON.parse(r),
			bin: i
		};
	}
	return {
		json: JSON.parse(new TextDecoder().decode(new Uint8Array(e))),
		bin: null
	};
}
function f(e) {
	let t = e.indexOf(",");
	if (t < 0) throw Error("Bad data URI in glTF file.");
	let n = e.slice(5, t), r = e.slice(t + 1), i = n.split(";")[0] || "application/octet-stream";
	if (n.endsWith(";base64")) {
		let e = atob(r), t = new Uint8Array(e.length);
		for (let n = 0; n < e.length; n++) t[n] = e.charCodeAt(n);
		return {
			mime: i,
			bytes: t
		};
	}
	return {
		mime: i,
		bytes: new TextEncoder().encode(decodeURIComponent(r))
	};
}
function p(e, t) {
	let n = new Float32Array(e.length);
	for (let r = 0; r + 2 < t.length; r += 3) {
		let i = t[r] * 3, a = t[r + 1] * 3, o = t[r + 2] * 3, s = e[a] - e[i], c = e[a + 1] - e[i + 1], l = e[a + 2] - e[i + 2], u = e[o] - e[i], d = e[o + 1] - e[i + 1], f = e[o + 2] - e[i + 2], p = c * f - l * d, m = l * u - s * f, h = s * d - c * u;
		for (let e of [
			i,
			a,
			o
		]) n[e] += p, n[e + 1] += m, n[e + 2] += h;
	}
	for (let e = 0; e < n.length; e += 3) {
		let t = Math.hypot(n[e], n[e + 1], n[e + 2]);
		t > 1e-8 ? (n[e] /= t, n[e + 1] /= t, n[e + 2] /= t) : (n[e] = 0, n[e + 1] = 1, n[e + 2] = 0);
	}
	return n;
}
function m(e, t = {}, n = "") {
	let { json: r, bin: i } = d(e), a = (r.buffers ?? []).map((e, n) => {
		if (e.uri === void 0) {
			if (n === 0 && i) return i;
			throw Error("A glTF buffer has no data.");
		}
		if (e.uri.startsWith("data:")) return f(e.uri).bytes;
		let r = t[e.uri];
		if (!r) throw Error(`The glTF file needs the external buffer "${e.uri}".`);
		return r;
	}), o = r.bufferViews ?? [], s = r.accessors ?? [], c = (e) => {
		let t = s[e], n = u[t.type] ?? 1, r = l[t.componentType] ?? 4, i = new Float32Array(t.count * n);
		if (t.bufferView === void 0) return i;
		let c = o[t.bufferView], d = a[c.buffer], f = new DataView(d.buffer, d.byteOffset, d.byteLength), p = c.byteStride ?? n * r, m = (c.byteOffset ?? 0) + (t.byteOffset ?? 0);
		for (let e = 0; e < t.count; e++) for (let a = 0; a < n; a++) {
			let o = m + e * p + a * r, s = 0;
			switch (t.componentType) {
				case 5120:
					s = f.getInt8(o);
					break;
				case 5121:
					s = f.getUint8(o);
					break;
				case 5122:
					s = f.getInt16(o, !0);
					break;
				case 5123:
					s = f.getUint16(o, !0);
					break;
				case 5125:
					s = f.getUint32(o, !0);
					break;
				case 5126: s = f.getFloat32(o, !0);
			}
			i[e * n + a] = s;
		}
		return i;
	}, m = (e) => {
		let t = s[e], n = l[t.componentType] ?? 4, r = new Uint32Array(t.count);
		if (t.bufferView === void 0) return r;
		let i = o[t.bufferView], c = a[i.buffer], u = new DataView(c.buffer, c.byteOffset, c.byteLength), d = (i.byteOffset ?? 0) + (t.byteOffset ?? 0);
		for (let e = 0; e < t.count; e++) {
			let i = d + e * n;
			switch (t.componentType) {
				case 5121:
					r[e] = u.getUint8(i);
					break;
				case 5123:
					r[e] = u.getUint16(i, !0);
					break;
				case 5125:
					r[e] = u.getUint32(i, !0);
					break;
				case 5126:
					r[e] = Math.max(0, Math.round(u.getFloat32(i, !0)));
					break;
				default: r[e] = 0;
			}
		}
		return r;
	}, h = [];
	for (let e of r.meshes ?? []) for (let t of e.primitives ?? []) {
		if ((t.mode ?? 4) !== 4) continue;
		let e = t.attributes ?? {};
		if (e.POSITION === void 0) continue;
		let n = c(e.POSITION), i = n.length / 3;
		if (i === 0) continue;
		let a = e.NORMAL === void 0 ? null : c(e.NORMAL), o = e.TEXCOORD_0 === void 0 ? null : c(e.TEXCOORD_0), s;
		if (t.indices !== void 0) s = m(t.indices);
		else {
			s = new Uint32Array(i);
			for (let e = 0; e < i; e++) s[e] = e;
		}
		let l = a && a.length >= i * 3 ? a : p(n, s), u = new Float32Array(i * 8);
		for (let e = 0; e < i; e++) {
			let t = e * 8;
			u[t] = n[e * 3], u[t + 1] = n[e * 3 + 1], u[t + 2] = n[e * 3 + 2], u[t + 3] = l[e * 3], u[t + 4] = l[e * 3 + 1], u[t + 5] = l[e * 3 + 2], u[t + 6] = o ? o[e * 2] : 0, u[t + 7] = o ? o[e * 2 + 1] : 0;
		}
		let d = null, f = -1;
		if (t.material !== void 0) {
			let e = r.materials?.[t.material]?.pbrMetallicRoughness;
			if (e?.baseColorFactor) {
				let t = e.baseColorFactor;
				d = [
					t[0] ?? 1,
					t[1] ?? 1,
					t[2] ?? 1,
					t[3] ?? 1
				];
			}
			if (e?.baseColorTexture?.index !== void 0) {
				let t = r.textures?.[e.baseColorTexture.index]?.source;
				t !== void 0 && (f = t);
			}
		}
		h.push({
			vertices: u,
			indices: s,
			color: d,
			textureSource: f
		});
	}
	if (h.length === 0) throw Error("The glTF file has no triangle meshes.");
	return {
		primitives: h,
		images: (r.images ?? []).map((e) => {
			if (e.bufferView !== void 0) {
				let t = o[e.bufferView], n = a[t.buffer], r = t.byteOffset ?? 0;
				return {
					bytes: n.subarray(r, r + t.byteLength),
					mimeType: e.mimeType ?? "image/png",
					uri: null
				};
			}
			if (e.uri?.startsWith("data:")) {
				let t = f(e.uri);
				return {
					bytes: t.bytes,
					mimeType: t.mime || "image/png",
					uri: null
				};
			}
			return {
				bytes: null,
				mimeType: e.mimeType ?? "",
				uri: e.uri ?? null
			};
		}),
		baseUrl: n
	};
}
async function h(e) {
	let t = await fetch(e);
	if (!t.ok) throw Error(`Could not load model "${e}" (${t.status}).`);
	let n = await t.arrayBuffer(), { json: r } = d(n), i = {}, a = typeof location < "u" ? location.href : void 0, o = new URL(e, a);
	for (let e of r.buffers ?? []) if (e.uri && !e.uri.startsWith("data:")) {
		let t = await fetch(new URL(e.uri, o));
		if (!t.ok) throw Error(`Could not load model buffer "${e.uri}" (${t.status}).`);
		i[e.uri] = new Uint8Array(await t.arrayBuffer());
	}
	return m(n, i, o.href);
}
async function g(e, t, n) {
	let i = e.primitives;
	if (i.length === 0) throw Error("The model has no triangle meshes.");
	let a = 0, o = 0;
	for (let e of i) a += e.vertices.length, o += e.indices.length;
	let s = new Float32Array(a), c = new Uint32Array(o), l = 0, u = 0, d = 0, f = .001;
	for (let e of i) {
		s.set(e.vertices, l);
		for (let t = 0; t < e.indices.length; t++) c[u + t] = e.indices[t] + d;
		for (let t = 0; t < e.vertices.length; t += 8) {
			let n = Math.hypot(e.vertices[t], e.vertices[t + 1], e.vertices[t + 2]);
			n > f && (f = n);
		}
		l += e.vertices.length, u += e.indices.length, d += e.vertices.length / 8;
	}
	let p = null, m = -1, h;
	for (let e of i) !p && e.color && (p = e.color), m < 0 && e.textureSource >= 0 && (m = e.textureSource);
	if (m >= 0) {
		let t = e.images[m];
		if (t) {
			let r = null;
			if (t.bytes) {
				let e = t.bytes.slice();
				r = new Blob([e.buffer], { type: t.mimeType || "image/png" });
			} else if (t.uri && e.baseUrl) {
				let n = typeof location < "u" ? location.href : void 0, i = await fetch(new URL(t.uri, new URL(e.baseUrl, n)));
				i.ok && (r = await i.blob());
			}
			if (r) {
				let e = await createImageBitmap(r);
				h = n(e), e.close();
			}
		}
	}
	return {
		mesh: r(t, {
			vertices: s,
			indices: c,
			radius: f
		}),
		texture: h,
		color: p ?? void 0
	};
}
export { n as a, c, e as i, m as n, t as o, g as r, r as s, h as t };

//# sourceMappingURL=gltf-DMWPBEIV.js.map