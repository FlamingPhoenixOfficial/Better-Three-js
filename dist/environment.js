// src/modules/environment.ts
var e = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;\n\nfn faceDirection(face: u32, uv: vec2f) -> vec3f {\n  let p = uv * 2.0 - vec2f(1.0);\n  switch face {\n    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }\n    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }\n    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }\n    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }\n    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }\n    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }\n  }\n}\n\n@compute @workgroup_size(8, 8, 1)\nfn main(@builtin(global_invocation_id) gid: vec3u) {\n  let size = textureDimensions(outputTexture);\n  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }\n  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);\n  let direction = faceDirection(gid.z, uv);\n  let longitude = atan2(direction.z, direction.x);\n  let latitude = acos(clamp(direction.y, -1.0, 1.0));\n  let sampleUv = vec2f(longitude / 6.28318530718 + 0.5, latitude / 3.14159265359);\n  let color = textureSampleLevel(sourceTexture, sourceSampler, sampleUv, 0.0);\n  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(color.rgb, 1.0));\n}\n", t = "\nconst PI: f32 = 3.14159265359;\n@group(0) @binding(0) var sourceCube: texture_cube<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var outputTexture: texture_storage_2d_array<rgba16float, write>;\nstruct Params { roughness: f32, sampleCount: u32, sourceResolution: f32, pad: f32 };\n@group(0) @binding(3) var<uniform> params: Params;\n\nfn faceDirection(face: u32, uv: vec2f) -> vec3f {\n  let p = uv * 2.0 - vec2f(1.0);\n  switch face {\n    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }\n    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }\n    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }\n    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }\n    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }\n    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }\n  }\n}\nfn radicalInverse(bitsInput: u32) -> f32 {\n  var bits = bitsInput;\n  bits = (bits << 16u) | (bits >> 16u);\n  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);\n  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);\n  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);\n  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);\n  return f32(bits) * 2.3283064365386963e-10;\n}\nfn importanceSampleGGX(xi: vec2f, n: vec3f, roughness: f32) -> vec3f {\n  let a = max(roughness * roughness, 0.001);\n  let phi = 2.0 * PI * xi.x;\n  let cosTheta = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));\n  let sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));\n  let hLocal = vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);\n  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(n.z) > 0.999);\n  let tangent = normalize(cross(up, n));\n  let bitangent = cross(n, tangent);\n  return normalize(tangent * hLocal.x + bitangent * hLocal.y + n * hLocal.z);\n}\n@compute @workgroup_size(8, 8, 1)\nfn main(@builtin(global_invocation_id) gid: vec3u) {\n  let size = textureDimensions(outputTexture);\n  if (gid.x >= size.x || gid.y >= size.y || gid.z >= 6u) { return; }\n  let uv = (vec2f(gid.xy) + vec2f(0.5)) / vec2f(size);\n  let n = faceDirection(gid.z, uv);\n  let v = n;\n  var sum = vec3f(0.0);\n  var totalWeight = 0.0;\n  for (var i = 0u; i < params.sampleCount; i = i + 1u) {\n    let xi = vec2f(f32(i) / f32(params.sampleCount), radicalInverse(i));\n    let h = importanceSampleGGX(xi, n, params.roughness);\n    let l = normalize(2.0 * dot(v, h) * h - v);\n    let nDotL = max(dot(n, l), 0.0);\n    if (nDotL > 0.0) {\n      let d = max(dot(n, h), 0.0001);\n      let a = max(params.roughness * params.roughness, 0.001);\n      let a2 = a * a;\n      let denom = d * d * (a2 - 1.0) + 1.0;\n      let distribution = a2 / max(PI * denom * denom, 0.000001);\n      let pdf = max(distribution * d / max(4.0 * dot(v, h), 0.0001), 0.0001);\n      let texelSolidAngle = 4.0 * PI / (6.0 * params.sourceResolution * params.sourceResolution);\n      // The source cube currently contains only the unfiltered base level.\n      // Keep sampling at LOD 0; sampling an uninitialised mip would corrupt the bake.\n      sum += textureSampleLevel(sourceCube, sourceSampler, l, 0.0).rgb * nDotL;\n      totalWeight += nDotL;\n    }\n  }\n  textureStore(outputTexture, vec2i(gid.xy), i32(gid.z), vec4f(sum / max(totalWeight, 0.0001), 1.0));\n}\n";
function n(e, t) {
	if (!e) throw TypeError("An equirectangular source texture view is required.");
	let n = t.size ?? 256, r = Math.floor(Math.log2(n)) + 1, i = t.mipLevelCount ?? r, a = t.sampleCount ?? 64;
	if (!Number.isInteger(n) || n < 4 || n & n - 1) throw RangeError("Environment cube size must be a power of two of at least 4.");
	if (!Number.isInteger(i) || i < 1 || i > r) throw RangeError(`Environment mipLevelCount must be between 1 and ${r}.`);
	if (!Number.isInteger(a) || a < 16 || a > 1024) throw RangeError("Environment sampleCount must be an integer between 16 and 1024.");
	return {
		size: n,
		mipLevelCount: i,
		sampleCount: a
	};
}
async function r(r, i, a, o = {}) {
	if (!r || !a) throw TypeError("A GPU device and source sampler are required.");
	let { size: s, mipLevelCount: c, sampleCount: l } = n(i, o), u = o.label ?? "b3-environment", d = r.createTexture({
		label: u,
		size: [
			s,
			s,
			6
		],
		dimension: "2d",
		format: "rgba16float",
		mipLevelCount: c,
		usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING
	});
	try {
		let n = r.createShaderModule({
			label: `${u}-equirect-to-cube`,
			code: e
		}), o = await r.createComputePipelineAsync({
			label: `${u}-equirect-to-cube`,
			layout: "auto",
			compute: {
				module: n,
				entryPoint: "main"
			}
		}), f = d.createView({
			dimension: "2d-array",
			baseMipLevel: 0,
			mipLevelCount: 1,
			baseArrayLayer: 0,
			arrayLayerCount: 6
		}), p = r.createBindGroup({
			layout: o.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: i
				},
				{
					binding: 1,
					resource: a
				},
				{
					binding: 2,
					resource: f
				}
			]
		}), m = r.createCommandEncoder({ label: `${u}-bake` }), h = m.beginComputePass({ label: "equirectangular-to-cube" });
		if (h.setPipeline(o), h.setBindGroup(0, p), h.dispatchWorkgroups(Math.ceil(s / 8), Math.ceil(s / 8), 6), h.end(), c > 1) {
			let e = r.createShaderModule({
				label: `${u}-ggx-prefilter`,
				code: t
			}), n = await r.createComputePipelineAsync({
				label: `${u}-ggx-prefilter`,
				layout: "auto",
				compute: {
					module: e,
					entryPoint: "main"
				}
			}), i = r.createSampler({
				label: `${u}-prefilter-sampler`,
				magFilter: "linear",
				minFilter: "linear",
				mipmapFilter: "linear",
				addressModeU: "clamp-to-edge",
				addressModeV: "clamp-to-edge",
				addressModeW: "clamp-to-edge"
			}), a = r.createBuffer({
				label: `${u}-prefilter-params`,
				size: 16,
				usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
			});
			for (let e = 1; e < c; e++) {
				let t = Math.max(1, s >> e), o = e / Math.max(1, c - 1), u = /* @__PURE__ */ new ArrayBuffer(16), f = new Float32Array(u), p = new Uint32Array(u);
				f[0] = o, p[1] = l, f[2] = s, r.queue.writeBuffer(a, 0, u);
				let h = d.createView({
					dimension: "cube",
					baseMipLevel: 0,
					mipLevelCount: 1,
					baseArrayLayer: 0,
					arrayLayerCount: 6
				}), g = d.createView({
					dimension: "2d-array",
					baseMipLevel: e,
					mipLevelCount: 1,
					baseArrayLayer: 0,
					arrayLayerCount: 6
				}), _ = r.createBindGroup({
					layout: n.getBindGroupLayout(0),
					entries: [
						{
							binding: 0,
							resource: h
						},
						{
							binding: 1,
							resource: i
						},
						{
							binding: 2,
							resource: g
						},
						{
							binding: 3,
							resource: { buffer: a }
						}
					]
				}), v = m.beginComputePass({ label: `ggx-prefilter-mip-${e}` });
				v.setPipeline(n), v.setBindGroup(0, _), v.dispatchWorkgroups(Math.ceil(t / 8), Math.ceil(t / 8), 6), v.end();
			}
			let o = d.createView({
				dimension: "cube",
				baseMipLevel: 0,
				mipLevelCount: c,
				baseArrayLayer: 0,
				arrayLayerCount: 6
			});
			return r.queue.submit([m.finish()]), {
				texture: d,
				view: o,
				sampler: r.createSampler({
					label: `${u}-sampler`,
					magFilter: "linear",
					minFilter: "linear",
					mipmapFilter: "linear",
					addressModeU: "clamp-to-edge",
					addressModeV: "clamp-to-edge",
					addressModeW: "clamp-to-edge"
				}),
				size: s,
				mipLevelCount: c,
				destroy() {
					d.destroy(), a.destroy();
				}
			};
		}
		return r.queue.submit([m.finish()]), {
			texture: d,
			view: d.createView({
				dimension: "cube",
				baseMipLevel: 0,
				mipLevelCount: c,
				baseArrayLayer: 0,
				arrayLayerCount: 6
			}),
			sampler: r.createSampler({
				label: `${u}-sampler`,
				magFilter: "linear",
				minFilter: "linear",
				mipmapFilter: "linear",
				addressModeU: "clamp-to-edge",
				addressModeV: "clamp-to-edge",
				addressModeW: "clamp-to-edge"
			}),
			size: s,
			mipLevelCount: c,
			destroy() {
				d.destroy();
			}
		};
	} catch (e) {
		throw d.destroy(), e;
	}
}
var i = e, a = t;
export { a as WGSL_ENVIRONMENT_PREFILTER, i as WGSL_EQUIRECT_TO_CUBE, r as createEnvironmentMap };

//# sourceMappingURL=environment.js.map