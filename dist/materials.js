import { compileWGSL as e } from "./shaders.js";
// src/modules/materials.ts
function t(e, t) {
	return Math.ceil(e / t) * t;
}
function n(e) {
	if (!e.code.trim()) throw TypeError("Material WGSL source must not be empty.");
	let t = e.uniformSize ?? 256;
	if (!Number.isInteger(t) || t < 16) throw RangeError("uniformSize must be an integer of at least 16 bytes.");
	let n = /* @__PURE__ */ new Set([0]);
	for (let t of [...e.textures ?? [], ...e.samplers ?? []]) {
		if (!Number.isInteger(t.binding) || t.binding < 1 || t.binding > 99) throw RangeError("Texture and sampler bindings must be integers from 1 to 99.");
		if (n.has(t.binding)) throw Error(`Duplicate material binding ${t.binding}.`);
		n.add(t.binding);
	}
}
var r = class {
	device;
	format;
	pipelineCache = /* @__PURE__ */ new Map();
	constructor(e, t) {
		this.device = e, this.format = t;
	}
	async createMeshMaterial(e, r, a, o) {
		n(e);
		let s = t(e.uniformSize ?? 256, 16), c = [{
			binding: 0,
			visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
			buffer: {
				type: "uniform",
				minBindingSize: s
			}
		}];
		for (let t of e.textures ?? []) c.push({
			binding: t.binding,
			visibility: t.visibility ?? GPUShaderStage.FRAGMENT,
			texture: {
				sampleType: t.sampleType ?? "float",
				viewDimension: t.viewDimension ?? "2d"
			}
		});
		for (let t of e.samplers ?? []) c.push({
			binding: t.binding,
			visibility: t.visibility ?? GPUShaderStage.FRAGMENT,
			sampler: { type: t.type ?? "filtering" }
		});
		c.sort((e, t) => e.binding - t.binding);
		let l = this.device.createBindGroupLayout({
			label: e.label ? `${e.label}-mesh-layout` : "b3-mesh-material-layout",
			entries: c
		}), u = this.device.createPipelineLayout({
			label: e.label ?? "b3-mesh-material-pipeline-layout",
			bindGroupLayouts: [
				r,
				a,
				l
			]
		}), d = await this.buildPipeline({
			...e,
			vertexBuffers: o,
			primitive: e.primitive ?? {
				topology: "triangle-list",
				cullMode: "none"
			},
			depthStencil: e.depthStencil ?? {
				format: "depth24plus",
				depthWriteEnabled: !0,
				depthCompare: "less"
			}
		}, u), f = this.device.createBuffer({
			label: e.label ? `${e.label}-uniforms` : "b3-mesh-material-uniforms",
			size: s,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		}), p = /* @__PURE__ */ new Map();
		for (let t of e.textures ?? []) p.set(t.binding, t.view);
		for (let t of e.samplers ?? []) p.set(t.binding, t.sampler);
		return new i(this.device, d, l, f, s, c, p, e.label ?? "b3-mesh-material", 2);
	}
	async create(e) {
		n(e);
		let r = t(e.uniformSize ?? 256, 16), a = [{
			binding: 0,
			visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
			buffer: {
				type: "uniform",
				minBindingSize: r
			}
		}];
		for (let t of e.textures ?? []) a.push({
			binding: t.binding,
			visibility: t.visibility ?? GPUShaderStage.FRAGMENT,
			texture: {
				sampleType: t.sampleType ?? "float",
				viewDimension: t.viewDimension ?? "2d"
			}
		});
		for (let t of e.samplers ?? []) a.push({
			binding: t.binding,
			visibility: t.visibility ?? GPUShaderStage.FRAGMENT,
			sampler: { type: t.type ?? "filtering" }
		});
		a.sort((e, t) => e.binding - t.binding);
		let o = JSON.stringify({
			code: e.code,
			format: e.format ?? this.format,
			vertexEntryPoint: e.vertexEntryPoint ?? "vs",
			fragmentEntryPoint: e.fragmentEntryPoint ?? "fs",
			vertexBuffers: e.vertexBuffers ?? [],
			primitive: e.primitive ?? {
				topology: "triangle-list",
				cullMode: "back"
			},
			depthStencil: e.depthStencil ?? null,
			blend: e.blend ?? null,
			entries: a.map((e) => ({
				binding: e.binding,
				visibility: e.visibility,
				buffer: e.buffer,
				texture: e.texture,
				sampler: e.sampler
			}))
		}), s = this.pipelineCache.get(o);
		if (!s) {
			let t = this.device.createBindGroupLayout({
				label: e.label ? `${e.label}-layout` : "b3-material-layout",
				entries: a
			}), n = this.device.createPipelineLayout({
				label: e.label ?? "b3-material-pipeline-layout",
				bindGroupLayouts: [t]
			});
			s = this.buildPipeline(e, n).then((e) => ({
				pipeline: e,
				layout: t
			})), this.pipelineCache.set(o, s), s.catch(() => this.pipelineCache.delete(o));
		}
		let { pipeline: c, layout: l } = await s, u = this.device.createBuffer({
			label: e.label ? `${e.label}-uniforms` : "b3-material-uniforms",
			size: r,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
		}), d = /* @__PURE__ */ new Map();
		for (let t of e.textures ?? []) d.set(t.binding, t.view);
		for (let t of e.samplers ?? []) d.set(t.binding, t.sampler);
		return new i(this.device, c, l, u, r, a, d, e.label ?? "b3-material");
	}
	async buildPipeline(t, n) {
		let r = await e(this.device, t.code, { label: t.label }), i = { format: t.format ?? this.format };
		return t.blend && (i.blend = t.blend), this.device.createRenderPipelineAsync({
			label: t.label ?? "b3-shader-material",
			layout: n,
			vertex: {
				module: r,
				entryPoint: t.vertexEntryPoint ?? "vs",
				buffers: t.vertexBuffers ?? []
			},
			fragment: {
				module: r,
				entryPoint: t.fragmentEntryPoint ?? "fs",
				targets: [i]
			},
			primitive: t.primitive ?? {
				topology: "triangle-list",
				cullMode: "back"
			},
			...t.depthStencil ? { depthStencil: t.depthStencil } : {}
		});
	}
}, i = class {
	pipeline;
	uniformBuffer;
	_bindGroup;
	get bindGroup() {
		return this._bindGroup;
	}
	label;
	uniformSize;
	meshCompatible;
	device;
	layout;
	entries;
	resources;
	bindGroupIndex;
	constructor(e, t, n, r, i, a, o, s, c = 0) {
		this.device = e, this.pipeline = t, this.layout = n, this.uniformBuffer = r, this.uniformSize = i, this.entries = a, this.resources = o, this.label = s, this.bindGroupIndex = c, this.meshCompatible = c === 2, this._bindGroup = this.createBindGroup();
	}
	bind(e) {
		e.setPipeline(this.pipeline), e.setBindGroup(this.bindGroupIndex, this.bindGroup);
	}
	bindMeshState(e, t) {
		if (this.bindGroupIndex !== 2) throw Error("This material was not created for World mesh rendering.");
		e.setPipeline(this.pipeline), e.setBindGroup(0, t), e.setBindGroup(2, this.bindGroup);
	}
	bindMeshBatch(e, t) {
		if (this.bindGroupIndex !== 2) throw Error("This material was not created for World mesh rendering.");
		e.setBindGroup(1, t);
	}
	bindMesh(e, t, n) {
		this.bindMeshState(e, t), this.bindMeshBatch(e, n);
	}
	setUniforms(e, t = 0) {
		let n = e instanceof ArrayBuffer ? new Uint8Array(e) : new Uint8Array(e.buffer, e.byteOffset, e.byteLength);
		if (!Number.isInteger(t) || t < 0 || t % 4 != 0) throw RangeError("Uniform byteOffset must be a non-negative multiple of 4.");
		if (t + n.byteLength > this.uniformSize) throw RangeError(`Uniform upload exceeds the ${this.uniformSize}-byte material buffer.`);
		if (n.byteLength % 4 != 0) throw RangeError("Uniform uploads must be a multiple of 4 bytes.");
		this.device.queue.writeBuffer(this.uniformBuffer, t, n);
	}
	setResource(e, t) {
		if (!this.entries.some((t) => t.binding === e && e !== 0)) throw RangeError(`Material binding ${e} is not a texture or sampler slot.`);
		this.resources.set(e, t), this._bindGroup = this.createBindGroup();
	}
	createBindGroup() {
		let e = [{
			binding: 0,
			resource: {
				buffer: this.uniformBuffer,
				size: this.uniformSize
			}
		}];
		for (let t of this.entries) {
			if (t.binding === 0) continue;
			let n = this.resources.get(t.binding);
			if (!n) throw Error(`Missing material resource for binding ${t.binding}.`);
			e.push({
				binding: t.binding,
				resource: n
			});
		}
		return this.device.createBindGroup({
			label: this.label,
			layout: this.layout,
			entries: e
		});
	}
};
export { r as MaterialSystem, i as ShaderMaterial };

//# sourceMappingURL=materials.js.map