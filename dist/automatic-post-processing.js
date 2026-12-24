import { createFullscreenPipeline as e } from "./shaders.js";
import { WGSL_BLOOM_THRESHOLD as t, WGSL_GAUSSIAN_BLUR as n } from "./post-processing.js";
// src/modules/automatic-post-processing.ts
var r = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\nstruct Params {\n  exposure: f32,\n  vignette: f32,\n  chromatic: f32,\n  toneMapping: f32,\n  bloomStrength: f32,\n  pad0: f32,\n  pad1: f32,\n  pad2: f32,\n};\n@group(0) @binding(2) var<uniform> params: Params;\n@group(0) @binding(3) var bloomTexture: texture_2d<f32>;\n\nfn aces(color: vec3f) -> vec3f {\n  let a = 2.51;\n  let b = 0.03;\n  let c = 2.43;\n  let d = 0.59;\n  let e = 0.14;\n  return clamp((color * (a * color + vec3f(b))) / (color * (c * color + vec3f(d)) + vec3f(e)), vec3f(0.0), vec3f(1.0));\n}\nfn linearToSrgb(color: vec3f) -> vec3f {\n  let low = color * 12.92;\n  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - vec3f(0.055);\n  return select(high, low, color <= vec3f(0.0031308));\n}\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let centered = input.uv * 2.0 - vec2f(1.0);\n  let shift = centered * params.chromatic * 0.002;\n  let red = textureSample(sourceTexture, sourceSampler, input.uv + shift).r;\n  let green = textureSample(sourceTexture, sourceSampler, input.uv).g;\n  let blue = textureSample(sourceTexture, sourceSampler, input.uv - shift).b;\n  let bloom = textureSample(bloomTexture, sourceSampler, input.uv).rgb * max(params.bloomStrength, 0.0);\n  var color = (vec3f(red, green, blue) + bloom) * max(params.exposure, 0.0);\n  if (params.toneMapping > 0.5) { color = linearToSrgb(aces(color)); }\n  let vignette = 1.0 - clamp(dot(centered, centered) * params.vignette, 0.0, 0.95);\n  return vec4f(color * vignette, 1.0);\n}\n", i = "\n@group(0) @binding(0) var colorTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\n@group(0) @binding(2) var depthTexture: texture_depth_2d;\nstruct DofParams {\n  focusDistance: f32,\n  focusRange: f32,\n  maxBlur: f32,\n  near: f32,\n  far: f32,\n  width: f32,\n  height: f32,\n  pad: f32,\n};\n@group(0) @binding(3) var<uniform> params: DofParams;\n\nfn linearDepth(depth: f32) -> f32 {\n  // WebGPU clip depth is 0..1 (near to far). Convert it to view distance.\n  return (params.near * params.far) / max(params.far - depth * (params.far - params.near), 0.0001);\n}\nfn circleOfConfusion(viewDepth: f32) -> f32 {\n  return clamp(abs(viewDepth - params.focusDistance) / max(params.focusRange, 0.0001), 0.0, 1.0);\n}\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let center = textureSample(colorTexture, sourceSampler, input.uv);\n  let size = vec2f(params.width, params.height);\n  let pixel = vec2i(clamp(input.uv * size, vec2f(0.0), size - vec2f(1.0)));\n  let centerCoc = circleOfConfusion(linearDepth(textureLoad(depthTexture, pixel, 0)));\n  let radius = params.maxBlur * centerCoc;\n  let texel = vec2f(1.0) / size;\n  var sum = center.rgb;\n  var weight = 1.0;\n  // 20 taps on a golden-angle spiral give a smooth round blur.\n  for (var i = 0u; i < 20u; i = i + 1u) {\n    let t = (f32(i) + 0.5) / 20.0;\n    let angle = f32(i) * 2.399963229728653;\n    let offset = vec2f(cos(angle), sin(angle)) * sqrt(t) * radius * texel;\n    sum += textureSample(colorTexture, sourceSampler, input.uv + offset).rgb;\n    weight += 1.0;\n  }\n  let blurred = sum / weight;\n  // Sharp pixels keep their exact color; no branch around textureSample, so control flow stays uniform.\n  return vec4f(mix(center.rgb, blurred, step(0.001, centerCoc)), center.a);\n}\n";
function a(e) {
	if (e === void 0 || e === !1) return null;
	if (e !== !0 && (typeof e != "object" || !e || Array.isArray(e))) throw TypeError("Bloom must be true, false or an options object.");
	let t = e === !0 ? {} : e, n = t.threshold ?? .7, r = t.knee ?? .2, i = t.strength ?? .6, a = t.radius ?? 1.5, o = t.passes ?? 2;
	if (!Number.isFinite(n) || n < 0 || n > 4) throw RangeError("Bloom threshold must be between 0 and 4.");
	if (!Number.isFinite(r) || r < 0 || r > 2) throw RangeError("Bloom knee must be between 0 and 2.");
	if (!Number.isFinite(i) || i < 0 || i > 4) throw RangeError("Bloom strength must be between 0 and 4.");
	if (!Number.isFinite(a) || a < .1 || a > 4) throw RangeError("Bloom radius must be between 0.1 and 4.");
	if (!Number.isInteger(o) || o < 1 || o > 4) throw RangeError("Bloom passes must be an integer between 1 and 4.");
	return {
		threshold: n,
		knee: r,
		strength: i,
		radius: a,
		passes: o
	};
}
function o(e) {
	if (e === void 0 || e === !1) return null;
	if (e !== !0 && (typeof e != "object" || !e || Array.isArray(e))) throw TypeError("Depth of field must be true, false or an options object.");
	let t = e === !0 ? {} : e, n = t.focusDistance ?? 10, r = t.focusRange ?? 6, i = t.maxBlur ?? 6;
	if (!Number.isFinite(n) || n <= 0) throw RangeError("Depth of field focusDistance must be greater than zero.");
	if (!Number.isFinite(r) || r <= 0) throw RangeError("Depth of field focusRange must be greater than zero.");
	if (!Number.isFinite(i) || i < 0 || i > 64) throw RangeError("Depth of field maxBlur must be between 0 and 64.");
	return {
		focusDistance: n,
		focusRange: r,
		maxBlur: i
	};
}
function s(e) {
	let t = e.exposure ?? 1, n = e.vignette ?? 0, r = e.chromaticAberration ?? 0;
	if (!Number.isFinite(t) || t <= 0) throw RangeError("Post-processing exposure must be greater than zero.");
	if (!Number.isFinite(n) || n < 0 || n > 4) throw RangeError("Vignette must be between 0 and 4.");
	if (!Number.isFinite(r) || r < 0 || r > 8) throw RangeError("Chromatic aberration must be between 0 and 8.");
	return {
		enabled: e.enabled ?? !0,
		toneMapping: e.toneMapping ?? "none",
		exposure: t,
		vignette: n,
		chromaticAberration: r,
		bloom: a(e.bloom),
		depthOfField: o(e.depthOfField)
	};
}
var c = class {
	device;
	format;
	pipeline = null;
	dofPipeline = null;
	thresholdPipeline = null;
	blurPipeline = null;
	sampler;
	params;
	dofParams = null;
	thresholdParams = null;
	blurParamsH = null;
	blurParamsV = null;
	configuration = s({
		enabled: !1,
		toneMapping: "none"
	});
	cachedSource = null;
	cachedBloom = null;
	cachedBindGroup = null;
	dofBindSource = null;
	dofBindDepth = null;
	dofBind = null;
	thresholdBindSource = null;
	thresholdBind = null;
	blurHBindSource = null;
	blurHBind = null;
	blurVBindSource = null;
	blurVBind = null;
	dofTexture = null;
	dofView = null;
	bloomA = null;
	bloomB = null;
	bloomAView = null;
	bloomBView = null;
	targetWidth = 0;
	targetHeight = 0;
	bloomWidth = 0;
	bloomHeight = 0;
	finalData = /* @__PURE__ */ new Float32Array(8);
	dofData = /* @__PURE__ */ new Float32Array(8);
	thresholdData = /* @__PURE__ */ new Float32Array(4);
	blurDataH = /* @__PURE__ */ new Float32Array(4);
	blurDataV = /* @__PURE__ */ new Float32Array(4);
	constructor(e, t) {
		this.device = e, this.format = t, this.sampler = e.createSampler({
			magFilter: "linear",
			minFilter: "linear"
		}), this.params = e.createBuffer({
			label: "b3-post-processing-params",
			size: 32,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		});
	}
	get enabled() {
		return this.configuration.enabled;
	}
	get options() {
		return this.configuration;
	}
	async configure(a = {}) {
		let o = s(a);
		if (o.enabled && !this.pipeline && (this.pipeline = await e(this.device, r, {
			format: this.format,
			label: "b3-automatic-post-processing"
		})), o.depthOfField && !this.dofPipeline && (this.dofPipeline = await e(this.device, i, {
			format: this.format,
			label: "b3-automatic-depth-of-field"
		}), this.dofParams ??= this.device.createBuffer({
			label: "b3-dof-params",
			size: 32,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		})), o.bloom) {
			this.thresholdPipeline ||= await e(this.device, t, {
				format: this.format,
				label: "b3-bloom-threshold"
			}), this.blurPipeline ||= await e(this.device, n, {
				format: this.format,
				label: "b3-bloom-blur"
			});
			let r = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
			this.thresholdParams ??= this.device.createBuffer({
				label: "b3-bloom-threshold-params",
				size: 16,
				usage: r
			}), this.blurParamsH ??= this.device.createBuffer({
				label: "b3-bloom-blur-h-params",
				size: 16,
				usage: r
			}), this.blurParamsV ??= this.device.createBuffer({
				label: "b3-bloom-blur-v-params",
				size: 16,
				usage: r
			});
		}
		this.configuration = o, this.invalidateBindings(), this.finalData[0] = o.exposure, this.finalData[1] = o.vignette, this.finalData[2] = o.chromaticAberration, this.finalData[3] = +(o.toneMapping === "aces"), this.finalData[4] = o.bloom ? o.bloom.strength : 0, this.finalData[5] = 0, this.finalData[6] = 0, this.finalData[7] = 0, this.device.queue.writeBuffer(this.params, 0, this.finalData), o.bloom && this.thresholdParams && (this.thresholdData[0] = o.bloom.threshold, this.thresholdData[1] = o.bloom.knee, this.thresholdData[2] = 0, this.thresholdData[3] = 0, this.device.queue.writeBuffer(this.thresholdParams, 0, this.thresholdData)), o.enabled && (o.bloom || o.depthOfField) || this.releaseTargets();
	}
	encode(e, t, n, r = {}) {
		if (!this.configuration.enabled) return;
		if (!this.pipeline) throw Error("Call configure() before enabling automatic post-processing.");
		let i = this.configuration.bloom, a = this.configuration.depthOfField, o = t;
		if (i || a) {
			let e = r.width, t = r.height;
			if (!Number.isInteger(e) || !Number.isInteger(t) || e < 1 || t < 1) throw RangeError("Bloom and depth of field need the target width and height in pixels.");
			this.ensureTargets(e, t);
		}
		if (a) {
			if (!r.depth) throw Error("Depth of field needs the scene depth view. Render with the built-in renderer, which passes its depth automatically.");
			let n = r.near ?? .1, i = r.far ?? 500;
			if (!Number.isFinite(n) || !Number.isFinite(i) || n <= 0 || i <= n) throw RangeError("Depth of field needs valid camera near and far clip distances.");
			this.encodeDof(e, t, r.depth, n, i, r.width, r.height), o = this.dofView;
		}
		let s = o;
		i && (this.encodeBloom(e, o, i), s = this.bloomAView), this.encodeFinal(e, o, s, n);
	}
	destroy() {
		this.releaseTargets(), this.params.destroy(), this.dofParams?.destroy(), this.thresholdParams?.destroy(), this.blurParamsH?.destroy(), this.blurParamsV?.destroy(), this.dofParams = null, this.thresholdParams = null, this.blurParamsH = null, this.blurParamsV = null;
	}
	encodeDof(e, t, n, r, i, a, o) {
		let s = this.configuration.depthOfField;
		this.dofData[0] = s.focusDistance, this.dofData[1] = s.focusRange, this.dofData[2] = s.maxBlur * (o / 1080), this.dofData[3] = r, this.dofData[4] = i, this.dofData[5] = a, this.dofData[6] = o, this.dofData[7] = 0, this.device.queue.writeBuffer(this.dofParams, 0, this.dofData), this.dofBindSource === t && this.dofBindDepth === n && this.dofBind || (this.dofBind = this.device.createBindGroup({
			layout: this.dofPipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: t
				},
				{
					binding: 1,
					resource: this.sampler
				},
				{
					binding: 2,
					resource: n
				},
				{
					binding: 3,
					resource: { buffer: this.dofParams }
				}
			]
		}), this.dofBindSource = t, this.dofBindDepth = n), this.draw(e, this.dofPipeline, this.dofBind, this.dofView);
	}
	encodeBloom(e, t, n) {
		this.blurDataH[0] = 1, this.blurDataH[1] = 0, this.blurDataH[2] = n.radius / this.bloomWidth, this.blurDataH[3] = n.radius / this.bloomHeight, this.blurDataV[0] = 0, this.blurDataV[1] = 1, this.blurDataV[2] = n.radius / this.bloomWidth, this.blurDataV[3] = n.radius / this.bloomHeight, this.device.queue.writeBuffer(this.blurParamsH, 0, this.blurDataH), this.device.queue.writeBuffer(this.blurParamsV, 0, this.blurDataV), this.thresholdBindSource === t && this.thresholdBind || (this.thresholdBind = this.device.createBindGroup({
			layout: this.thresholdPipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: t
				},
				{
					binding: 1,
					resource: this.sampler
				},
				{
					binding: 2,
					resource: { buffer: this.thresholdParams }
				}
			]
		}), this.thresholdBindSource = t), this.draw(e, this.thresholdPipeline, this.thresholdBind, this.bloomAView), this.blurHBindSource === this.bloomAView && this.blurHBind || (this.blurHBind = this.device.createBindGroup({
			layout: this.blurPipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: this.bloomAView
				},
				{
					binding: 1,
					resource: this.sampler
				},
				{
					binding: 2,
					resource: { buffer: this.blurParamsH }
				}
			]
		}), this.blurHBindSource = this.bloomAView), this.blurVBindSource === this.bloomBView && this.blurVBind || (this.blurVBind = this.device.createBindGroup({
			layout: this.blurPipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: this.bloomBView
				},
				{
					binding: 1,
					resource: this.sampler
				},
				{
					binding: 2,
					resource: { buffer: this.blurParamsV }
				}
			]
		}), this.blurVBindSource = this.bloomBView);
		for (let t = 0; t < n.passes; t++) this.draw(e, this.blurPipeline, this.blurHBind, this.bloomBView), this.draw(e, this.blurPipeline, this.blurVBind, this.bloomAView);
	}
	encodeFinal(e, t, n, r) {
		this.cachedSource === t && this.cachedBloom === n && this.cachedBindGroup || (this.cachedBindGroup = this.device.createBindGroup({
			layout: this.pipeline.getBindGroupLayout(0),
			entries: [
				{
					binding: 0,
					resource: t
				},
				{
					binding: 1,
					resource: this.sampler
				},
				{
					binding: 2,
					resource: { buffer: this.params }
				},
				{
					binding: 3,
					resource: n
				}
			]
		}), this.cachedSource = t, this.cachedBloom = n), this.draw(e, this.pipeline, this.cachedBindGroup, r);
	}
	draw(e, t, n, r) {
		let i = e.beginRenderPass({ colorAttachments: [{
			view: r,
			loadOp: "clear",
			storeOp: "store",
			clearValue: {
				r: 0,
				g: 0,
				b: 0,
				a: 1
			}
		}] });
		i.setPipeline(t), i.setBindGroup(0, n), i.draw(3), i.end();
	}
	ensureTargets(e, t) {
		if (e === this.targetWidth && t === this.targetHeight) return;
		this.releaseTargets(), this.targetWidth = e, this.targetHeight = t;
		let n = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
		this.configuration.depthOfField && (this.dofTexture = this.device.createTexture({
			label: "b3-dof-color",
			size: [
				e,
				t,
				1
			],
			format: this.format,
			usage: n
		}), this.dofView = this.dofTexture.createView()), this.configuration.bloom && (this.bloomWidth = Math.max(1, Math.floor(e / 2)), this.bloomHeight = Math.max(1, Math.floor(t / 2)), this.bloomA = this.device.createTexture({
			label: "b3-bloom-a",
			size: [
				this.bloomWidth,
				this.bloomHeight,
				1
			],
			format: this.format,
			usage: n
		}), this.bloomB = this.device.createTexture({
			label: "b3-bloom-b",
			size: [
				this.bloomWidth,
				this.bloomHeight,
				1
			],
			format: this.format,
			usage: n
		}), this.bloomAView = this.bloomA.createView(), this.bloomBView = this.bloomB.createView()), this.invalidateBindings();
	}
	releaseTargets() {
		this.dofTexture?.destroy(), this.bloomA?.destroy(), this.bloomB?.destroy(), this.dofTexture = null, this.dofView = null, this.bloomA = null, this.bloomB = null, this.bloomAView = null, this.bloomBView = null, this.targetWidth = 0, this.targetHeight = 0, this.bloomWidth = 0, this.bloomHeight = 0, this.invalidateBindings();
	}
	invalidateBindings() {
		this.cachedSource = null, this.cachedBloom = null, this.cachedBindGroup = null, this.dofBindSource = null, this.dofBindDepth = null, this.dofBind = null, this.thresholdBindSource = null, this.thresholdBind = null, this.blurHBindSource = null, this.blurHBind = null, this.blurVBindSource = null, this.blurVBind = null;
	}
}, l = r, u = i;
export { c as AutomaticPostProcessing, u as WGSL_AUTOMATIC_DEPTH_OF_FIELD, l as WGSL_AUTOMATIC_POST_PROCESSING };

//# sourceMappingURL=automatic-post-processing.js.map