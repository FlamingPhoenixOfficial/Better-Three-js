import { WGSL_PBR_MESH as e } from "./shaders.js";
// src/modules/pbr.ts
function t(e) {
	let t = e.baseColor ?? [
		1,
		1,
		1,
		1
	];
	if (t.length !== 4 || t.some((e) => !Number.isFinite(e) || e < 0)) throw RangeError("PBR baseColor must contain four finite, non-negative components.");
	let n = e.metallic ?? 0, r = e.roughness ?? .5, i = e.environmentIntensity ?? 1, a = e.exposure ?? 1, o = e.emissiveFactor ?? [
		0,
		0,
		0
	];
	if (!Number.isFinite(n) || n < 0 || n > 1) throw RangeError("PBR metallic must be between 0 and 1.");
	if (!Number.isFinite(r) || r < .045 || r > 1) throw RangeError("PBR roughness must be between 0.045 and 1.");
	if (!Number.isFinite(i) || i < 0) throw RangeError("PBR environmentIntensity must be finite and non-negative.");
	if (!Number.isFinite(a) || a <= 0) throw RangeError("PBR exposure must be finite and greater than zero.");
	if (o.length !== 3 || o.some((e) => !Number.isFinite(e) || e < 0)) throw RangeError("PBR emissiveFactor must contain three finite, non-negative components.");
	if (!e.environment || !e.environmentSampler) throw TypeError("PBR materials require an environment cube view and filtering sampler.");
}
async function n(n, r) {
	t(r);
	let i = r.baseColor ?? [
		1,
		1,
		1,
		1
	], a = r.emissiveFactor ?? [
		0,
		0,
		0
	], o = await n.createMeshMaterial({
		label: r.label ?? "b3-pbr-material",
		code: e,
		uniformSize: 64,
		textures: [
			{
				binding: 1,
				view: r.environment,
				viewDimension: "cube",
				sampleType: "float"
			},
			{
				binding: 3,
				view: r.metallicRoughnessMap ?? n.white.gpu.createView(),
				viewDimension: "2d",
				sampleType: "float"
			},
			{
				binding: 4,
				view: r.normalMap ?? n.white.gpu.createView(),
				viewDimension: "2d",
				sampleType: "float"
			},
			{
				binding: 5,
				view: r.occlusionMap ?? n.white.gpu.createView(),
				viewDimension: "2d",
				sampleType: "float"
			},
			{
				binding: 6,
				view: r.emissiveMap ?? n.white.gpu.createView(),
				viewDimension: "2d",
				sampleType: "float"
			}
		],
		samplers: [{
			binding: 2,
			sampler: r.environmentSampler,
			type: "filtering"
		}, {
			binding: 7,
			sampler: n.device.createSampler({
				magFilter: "linear",
				minFilter: "linear",
				addressModeU: "repeat",
				addressModeV: "repeat"
			}),
			type: "filtering"
		}]
	});
	return o.setUniforms(new Float32Array([
		i[0],
		i[1],
		i[2],
		i[3],
		r.metallic ?? 0,
		r.roughness ?? .5,
		r.environmentIntensity ?? 1,
		r.exposure ?? 1,
		+!!r.metallicRoughnessMap,
		+!!r.normalMap,
		+!!r.occlusionMap,
		+!!r.emissiveMap,
		a[0],
		a[1],
		a[2],
		0
	])), o;
}
export { n as createPbrMeshMaterial };

//# sourceMappingURL=pbr.js.map