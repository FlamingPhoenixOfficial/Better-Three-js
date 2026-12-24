import { compileWGSL as e, createFullscreenPipeline as t } from "./shaders.js";
// src/modules/post-processing.ts
async function n(e, n, r) {
	let i = await t(e, n, r);
	return {
		pipeline: i,
		encode(e, t, n, r = [
			0,
			0,
			0,
			0
		]) {
			let a = e.beginRenderPass({ colorAttachments: [{
				view: t,
				clearValue: {
					r: r[0],
					g: r[1],
					b: r[2],
					a: r[3]
				},
				loadOp: "clear",
				storeOp: "store"
			}] });
			a.setPipeline(i), n && a.setBindGroup(0, n), a.draw(3), a.end();
		}
	};
}
async function r(t, n, r = {}) {
	let i = await e(t, n, r), a = await t.createComputePipelineAsync({
		label: r.label ?? "b3-custom-compute-pass",
		layout: "auto",
		compute: {
			module: i,
			entryPoint: r.entryPoint ?? "main"
		}
	});
	return {
		pipeline: a,
		encode(e, t, n) {
			if (t.some((e) => !Number.isInteger(e) || e < 1)) throw RangeError("Compute workgroup dimensions must be positive integers.");
			let r = e.beginComputePass();
			r.setPipeline(a), n && r.setBindGroup(0, n), r.dispatchWorkgroups(t[0], t[1], t[2]), r.end();
		}
	};
}
var i = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\nstruct BloomThresholdParams { threshold: f32, knee: f32, pad0: f32, pad1: f32 };\n@group(0) @binding(2) var<uniform> params: BloomThresholdParams;\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let color = textureSample(sourceTexture, sourceSampler, input.uv).rgb;\n  let brightness = max(color.r, max(color.g, color.b));\n  let soft = clamp(brightness - params.threshold + params.knee, 0.0, 2.0 * params.knee);\n  let contribution = max(brightness - params.threshold, soft * soft / max(4.0 * params.knee, 0.0001));\n  return vec4f(color * contribution / max(brightness, 0.0001), 1.0);\n}\n", a = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\nstruct BlurParams { direction: vec2f, texelSize: vec2f };\n@group(0) @binding(2) var<uniform> params: BlurParams;\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let stepUv = params.direction * params.texelSize;\n  var color = textureSample(sourceTexture, sourceSampler, input.uv).rgb * 0.227027;\n  color += textureSample(sourceTexture, sourceSampler, input.uv + stepUv * 1.384615).rgb * 0.316216;\n  color += textureSample(sourceTexture, sourceSampler, input.uv - stepUv * 1.384615).rgb * 0.316216;\n  color += textureSample(sourceTexture, sourceSampler, input.uv + stepUv * 3.230769).rgb * 0.070270;\n  color += textureSample(sourceTexture, sourceSampler, input.uv - stepUv * 3.230769).rgb * 0.070270;\n  return vec4f(color, 1.0);\n}\n", o = "\n@group(0) @binding(0) var sceneTexture: texture_2d<f32>;\n@group(0) @binding(1) var bloomTexture: texture_2d<f32>;\n@group(0) @binding(2) var sourceSampler: sampler;\nstruct BloomCompositeParams { strength: f32, pad0: f32, pad1: f32, pad2: f32 };\n@group(0) @binding(3) var<uniform> params: BloomCompositeParams;\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let scene = textureSample(sceneTexture, sourceSampler, input.uv);\n  let bloom = textureSample(bloomTexture, sourceSampler, input.uv);\n  return vec4f(scene.rgb + bloom.rgb * max(params.strength, 0.0), scene.a);\n}\n", s = "\n@group(0) @binding(0) var colorTexture: texture_2d<f32>;\n@group(0) @binding(1) var depthTexture: texture_depth_2d;\n@group(0) @binding(2) var sourceSampler: sampler;\nstruct DofParams { focusDepth: f32, focusRange: f32, maxBlur: f32, pad0: f32, texelSize: vec2f, pad1: vec2f };\n@group(0) @binding(3) var<uniform> params: DofParams;\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let depth = textureSampleLevel(depthTexture, sourceSampler, input.uv, 0.0);\n  let coc = clamp(abs(depth - params.focusDepth) / max(params.focusRange, 0.0001), 0.0, 1.0);\n  let radius = coc * max(params.maxBlur, 0.0);\n  let delta = params.texelSize * radius;\n  var color = textureSample(colorTexture, sourceSampler, input.uv).rgb * 0.2;\n  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(delta.x, 0.0)).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv - vec2f(delta.x, 0.0)).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(0.0, delta.y)).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv - vec2f(0.0, delta.y)).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv + delta).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv - delta).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(delta.x, -delta.y)).rgb * 0.1;\n  color += textureSample(colorTexture, sourceSampler, input.uv + vec2f(-delta.x, delta.y)).rgb * 0.1;\n  let original = textureSample(colorTexture, sourceSampler, input.uv);\n  return vec4f(mix(original.rgb, color, coc), original.a);\n}\n", c = "\n@group(0) @binding(0) var sourceTexture: texture_2d<f32>;\n@group(0) @binding(1) var sourceSampler: sampler;\nstruct ScreenParams { vignette: f32, chromatic: f32, pad0: f32, pad1: f32 };\n@group(0) @binding(2) var<uniform> params: ScreenParams;\n@fragment\nfn fs(input: B3FullscreenOut) -> @location(0) vec4f {\n  let centered = input.uv * 2.0 - vec2f(1.0);\n  let radius = dot(centered, centered);\n  let shift = centered * params.chromatic * 0.002;\n  let red = textureSample(sourceTexture, sourceSampler, input.uv + shift).r;\n  let green = textureSample(sourceTexture, sourceSampler, input.uv).g;\n  let blue = textureSample(sourceTexture, sourceSampler, input.uv - shift).b;\n  let vignette = 1.0 - clamp(radius * params.vignette, 0.0, 0.9);\n  return vec4f(vec3f(red, green, blue) * vignette, 1.0);\n}\n";
export { o as WGSL_BLOOM_COMPOSITE, i as WGSL_BLOOM_THRESHOLD, s as WGSL_DEPTH_OF_FIELD, a as WGSL_GAUSSIAN_BLUR, c as WGSL_SCREEN_SPACE, r as createComputePass, n as createFullscreenPass };

//# sourceMappingURL=post-processing.js.map