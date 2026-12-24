# Better-Three-js

A small, fast, WebGPU-first 3D game library for the web. Built from scratch with TypeScript.
It has a data-oriented core, GPU-driven drawing, built-in cameras and optional modules.

The repo is the package. People use it straight from GitHub. No other host is needed.

## Use it from GitHub

### 1. With npm, straight from a version tag

```bash
npm install github:FlamingPhoenixOfficial/Better-Three-js#v0.1.0
```

The `prepare` script builds the package during install. Works with Vite, Webpack and other tools.

```js
import { createGame, Cube, Plane } from 'better-three-js';
import { moveCircle } from 'better-three-js/physics';
```

### 2. In a plain web page, with no build tool

```html
<script type="module">
  import { createGame, Cube, Plane }
    from "https://esm.sh/gh/FlamingPhoenixOfficial/Better-Three-js@v0.1.0";
</script>
```

The CDN reads the GitHub tag and serves the files. We host nothing.

### 3. jsDelivr (built files inside the release tag)

```
https://cdn.jsdelivr.net/gh/FlamingPhoenixOfficial/Better-Three-js@v0.1.0/dist/index.js
```

### 4. Download the files

Every GitHub Release has the built JavaScript files (dist/*.js) attached. Download them and put them in your project.

Version tags (`v0.1.0`, `v0.2.0`, ...) never move, so links stay stable.

## Quick start

```js
import { createGame, Cube, Plane } from 'better-three-js';

const game = await createGame(); // full-window canvas (or pass { canvas })

game.background(0x0e1420);
game.world.spawn(Plane, { at: [0, 0, 0], scale: [20, 1, 20], color: 0x2b3446 });
const cube = game.world.spawn(Cube, { at: [0, 1, 0], color: 0xff8a3d });

game.cameras.thirdPerson(cube, { distance: 6 });
game.onUpdate((dt) => game.world.turn(cube, dt));
game.start();
```

## What is inside

- **WebGPU only.** No WebGL layer. Shaders in WGSL.
- **Data-oriented core.** Entities live in flat typed arrays.
- **GPU-driven drawing.** A compute shader culls instances on the card, then indirect draws run.
- **GPU particles (VFX).** `game.vfx()` adds an emitter: a compute shader moves and recycles particles on the card, then one indirect draw paints soft additive or alpha-blended sprites. Up to millions of particles per emitter, set by `max`. Pass `texture` to use your own sprite image (RGB tints, alpha cuts the shape); the default is a soft round glow. Add `sort: true` to an alpha-blended emitter to depth-sort particles far to near before drawing.
- **Nanite-style geometry.** `game.nanite(mesh)` splits a high-detail mesh into triangle clusters and automatic LOD levels. A compute shader culls clusters and picks the LOD on the GPU by screen-space error, then one indirect draw paints every visible cluster from storage buffers. No vertex or index buffers are bound.
- **Built-in cameras.** Third-person follow and top-down orbit.
- **Input.** Keyboard, mouse, touch stick, gamepad.
- **glTF loader.** `.gltf` and `.glb` models.
- **Directional shadows.** One shadow map with a soft 3x3 edge.
- **Renderer-managed post-processing.** `game.renderer.configurePostProcessing()` adds bloom, depth of field, ACES tone mapping, exposure, vignette and chromatic aberration to the built scene. Off until you ask for it.
- **Uncapped frame rate.** `createGame({ uncapped: true })` starts each frame when the GPU finishes the last one. The stats overlay then shows real throughput instead of a fixed 60 FPS.
- **Small core, optional parts.** Extra entry points load only when used.

## Optional modules

```js
import { moveCircle, circlesOverlap, boxesOverlap, spheresOverlap } from 'better-three-js/physics';
import { createAudio } from 'better-three-js/audio';
import { save, load, remove, has } from 'better-three-js/save';
import { loadText, loadJSON, loadImageBitmap } from 'better-three-js/assets';
import { parseGLTF, loadGLTF, toModel } from 'better-three-js/gltf';
import { Tween, TweenManager, easing } from 'better-three-js/animation';
import { raycastAabb, raycastSphere, aabbOverlap3D } from 'better-three-js/spatial';
import { ECSWorld, defineComponent } from 'better-three-js/ecs';
import { NavigationGrid } from 'better-three-js/pathfinding';
import { CollisionWorld3D } from 'better-three-js/collision';
import { createScene, SceneSerializer } from 'better-three-js/scene';
import { MaterialSystem } from 'better-three-js/materials';
import { createPbrMeshMaterial } from 'better-three-js/pbr';
import { createEnvironmentMap } from 'better-three-js/environment';
import { RenderGraph } from 'better-three-js/render-graph';
import { createFullscreenPass, createComputePass } from 'better-three-js/post-processing';
import {
  compileWGSL, WGSL_NOISE, WGSL_FBM, WGSL_SDF, WGSL_PALETTE, WGSL_COLOR,
  WGSL_FULLSCREEN_VERTEX, WGSL_SHADER_EXAMPLES,
} from 'better-three-js/shaders';
```

### Custom WGSL shaders

`better-three-js/shaders` is an optional shader-authoring toolkit. It provides asynchronous WGSL compilation with structured diagnostics, reusable noise/color chunks, a full-screen triangle stage and a helper for creating full-screen render pipelines.

```ts
import {
  compileWGSL, createFullscreenPipeline, WGSL_NOISE, WGSL_COLOR, WGSL_FULLSCREEN_VERTEX,
} from 'better-three-js/shaders';

const fragmentSource = `
  ${WGSL_NOISE}
  ${WGSL_COLOR}

  @fragment
  fn fs(input: B3FullscreenOut) -> @location(0) vec4f {
    let n = b3ValueNoise(input.uv * 8.0);
    let rim = b3Fresnel(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, 1.0), 3.0);
    let color = b3ToneMapAces(vec3f(0.08, 0.25, 0.8) * (0.4 + n + rim));
    return vec4f(color, 1.0);
  }
`;

// Low-level path: inspect a shader module before creating your own pipeline.
const shaderModule = await compileWGSL(
  game.renderer.device,
  `${WGSL_FULLSCREEN_VERTEX}\\n${fragmentSource}`,
  { label: 'my-procedural-material' },
);

// Higher-level path: build a full-screen pipeline in one call.
const pipeline = await createFullscreenPipeline(game.renderer.device, fragmentSource, {
  format: navigator.gpu.getPreferredCanvasFormat(),
  label: 'procedural-background',
});
```

`createFullscreenPipeline()` composes the shared full-screen vertex stage with your fragment source and creates an auto-layout render pipeline. It is useful for post-processing, procedural backgrounds and full-screen effects; bind groups and render targets remain under your control. Compilation errors throw `ShaderCompilationError` with line/column diagnostics. Try the [live WGSL playground](https://flamingphoenixofficial.github.io/Better-Three-js/shader-playground.html) to edit and preview shaders in a WebGPU browser.

Reusable WGSL helper chunks (concatenate the ones you need before your fragment stage):

- `WGSL_FULLSCREEN_VERTEX`: the shared fullscreen triangle and `B3FullscreenOut` (`uv` with 0,0 at the top left).
- `WGSL_NOISE`: hash, `b3Random`, `b3ValueNoise`, `b3CellRandom` and `b3Voronoi` (nearest and second nearest cell distances).
- `WGSL_FBM`: `b3Fbm` (5 octaves), `b3Ridged` (bright ridges) and `b3Warp` (domain warp offset).
- `WGSL_SDF`: `b3Rotate2D`, `b3SdCircle`, `b3SdBox`, `b3SdSegment`, `b3Smin` and `b3Smax` smooth blends.
- `WGSL_PALETTE`: `b3Palette` cosine palette, plus `b3SrgbToLinear` and `b3LinearToSrgb`.
- `WGSL_COLOR`: HSV conversion, luminance, Fresnel and ACES tone mapping.
- `WGSL_SHADER_EXAMPLES`: 13 ready-to-run fragment examples (Aurora, Plasma, Noise field, Fractal clouds, Voronoi cells, Metaballs, Raymarched orbs, Mandelbrot zoom, Warp tunnel, Lava flow, Kaleidoscope, Starfield, Synthwave grid). Each has `id`, `name`, `description` and `code`; the code expects a 32-byte `globals` uniform (time, resolution, mouse).

The [live WGSL playground](https://flamingphoenixofficial.github.io/Better-Three-js/shader-playground.html) loads all 13 examples, adds every helper chunk to your source, shows compile time and diagnostics, supports Ctrl+Enter to compile and a Copy source button, and previews the shader uncapped with a live FPS readout.

### Shader materials

The renderer exposes a reusable material factory with pipeline caching, explicit uniform/texture/sampler bindings and render-pass integration.

```ts
const material = await game.renderer.createMaterial({
  label: 'animated-gradient',
  uniformSize: 16,
  code: `
    struct Params { time: f32, pad0: f32, pad1: f32, pad2: f32 }
    @group(0) @binding(0) var<uniform> params: Params;

    @vertex
    fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
      let p = array<vec2f, 3>(
        vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0)
      );
      return vec4f(p[i], 0.0, 1.0);
    }

    @fragment
    fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
      let wave = 0.5 + 0.5 * sin(p.x * 0.01 + params.time);
      return vec4f(wave, 0.2, 1.0 - wave, 1.0);
    }
  `,
});

material.setUniforms(new Float32Array([elapsedSeconds, 0, 0, 0]));
// Inside an application-owned render pass:
material.bind(renderPass);
renderPass.draw(3);
```

Binding 0 is a uniform buffer. Declare texture and sampler slots in the descriptor with explicit binding numbers and initial GPU views/samplers; replace them later with `material.setResource(binding, resource)`. Uniform uploads are bounds/alignment checked. Identical shader and pipeline-state descriptions share a cached render pipeline. The renderer still owns its optimized built-in instancing, culling and shadow path; custom materials are currently rendered through application-owned render passes rather than silently changing existing mesh batches.

The shader compiler normalizes common rich-text punctuation (smart quotes, typographic dashes, ellipses, non-breaking spaces and byte-order marks) before compilation. The live playground reports when it has normalized pasted source.

### Post-processing and custom compute passes

Post-processing effects are fullscreen render passes that can be scheduled with the render graph. The module includes bloom threshold extraction, separable Gaussian blur, bloom composition, depth of field and a vignette/chromatic-aberration screen-space shader. `createFullscreenPass()` compiles any fragment effect, while `createComputePass()` wraps a custom WGSL compute pipeline. Both encode into a caller-owned command encoder.

The renderer can render its normal instanced scene into an application-owned color target by passing its view as the third argument to `render()`. Resize the renderer to the target dimensions first. The current depth attachment is also exposed as a sampleable texture for depth-aware effects.

```ts
import {
  createFullscreenPass, WGSL_SCREEN_SPACE, RenderGraph,
} from 'better-three-js';

const device = game.renderer.device;
const width = canvas.width;
const height = canvas.height;
game.renderer.resize(width, height);

const sceneTarget = device.createTexture({
  size: [width, height, 1],
  format: navigator.gpu.getPreferredCanvasFormat(),
  usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
});
game.renderer.render([0, 0, 0, 1], 1 / 60, sceneTarget.createView());

const effect = await createFullscreenPass(device, WGSL_SCREEN_SPACE, {
  format: navigator.gpu.getPreferredCanvasFormat(),
});
// Create effectBindGroup with effect.pipeline.getBindGroupLayout(0),
// binding the sceneTarget view, a filtering sampler and its uniform buffer.

const context = canvas.getContext('webgpu')!;
const swapchainTexture = context.getCurrentTexture();
const graph = new RenderGraph();
const source = graph.importTexture(sceneTarget, 'scene-color');
const output = graph.importTexture(swapchainTexture, 'canvas-output');
graph.addPass({
  name: 'screen-space',
  reads: [source],
  writes: [output],
  execute: ({ encoder, texture }) => {
    effect.encode(encoder, texture(output).createView(), effectBindGroup);
  },
});
const compiled = graph.compile(device);
const encoder = device.createCommandEncoder();
compiled.encode(encoder);
device.queue.submit([encoder.finish()]);
await device.queue.onSubmittedWorkDone();
compiled.destroy();
sceneTarget.destroy();
```

For depth of field, bind `game.renderer.depthTextureResource.createView()` as the depth input to `WGSL_DEPTH_OF_FIELD`; its depth attachment is sampleable. Bloom is typically threshold → horizontal blur → vertical blur → composite, with a distinct graph texture for each output. The built-in shaders expose their uniform and texture bindings in source; create bind groups matching those declarations. Custom compute effects use `createComputePass()` inside a graph pass callback. The engine provides the effect building blocks and scheduling; the application still owns effect parameters, bind groups, intermediate dimensions and quality settings.

### Physically based materials

The PBR mesh-material helper uses a metallic/roughness workflow with a GGX microfacet BRDF, Schlick Fresnel, Smith geometry, the renderer's directional light and PCF shadow map, environment-cube lighting, ACES tone mapping and linear-to-sRGB output.

```ts
import { createPbrMeshMaterial } from 'better-three-js';

// Supply a cube view with a prefiltered roughness mip chain.
// The engine samples its mip levels; it does not bake the environment map yet.
const environmentView = prefilteredEnvironment.createView({ dimension: 'cube' });
const environmentSampler = game.renderer.device.createSampler({
  magFilter: 'linear',
  minFilter: 'linear',
  mipmapFilter: 'linear',
});
const metal = await createPbrMeshMaterial(game.renderer, {
  environment: environmentView,
  environmentSampler,
  baseColor: [0.82, 0.48, 0.16, 1],
  metallic: 0.9,
  roughness: 0.24,
  environmentIntensity: 1.1,
  exposure: 1,
});
const prop = game.world.spawn(Cube, { at: [0, 1, 0], material: metal });
```

Use a prefiltered cube texture with mip levels: the shader samples the highest mip for diffuse irradiance and roughness-selected mips for specular reflections. Environment-map generation/import is still application-owned. The built-in directional shadow map is sampled with a 3×3 PCF filter. The PBR helper currently targets opaque world meshes and one directional light; alpha blending, normal/metallic-roughness maps, multiple lights, and environment prefilter baking remain future work.

### Render graph

The render graph declares texture reads/writes and schedules passes from producer/consumer dependencies. It also aliases compatible transient textures when their lifetimes do not overlap. The graph encodes into a command encoder owned by your renderer; it does not submit or present for you.

```ts
import { RenderGraph } from 'better-three-js';

const device = game.renderer.device;
const commandEncoder = device.createCommandEncoder();
const graph = new RenderGraph();
const sceneColor = graph.createTexture({
  label: 'scene-color',
  size: [canvas.width, canvas.height, 1],
  format: navigator.gpu.getPreferredCanvasFormat(),
  usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
});
const postColor = graph.createTexture({
  label: 'post-color',
  size: [canvas.width, canvas.height, 1],
  format: navigator.gpu.getPreferredCanvasFormat(),
  usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
});

graph.addPass({
  name: 'post-process',
  reads: [sceneColor],
  writes: [postColor],
  execute: ({ device, encoder, texture }) => {
    // Begin a render/compute pass using texture(sceneColor) and texture(postColor).
  },
});
graph.addPass({
  name: 'scene',
  writes: [sceneColor],
  execute: ({ encoder, texture }) => {
    // Encode the scene pass.
  },
});

const compiled = graph.compile(device);
compiled.encode(commandEncoder);
device.queue.submit([commandEncoder.finish()]);
// When the graph is no longer in use:
await device.queue.onSubmittedWorkDone();
compiled.destroy();
```

A transient handle must have one writer; readers are automatically ordered after it. Passes may be declared in any order. Use a new handle for each successive output (ping-pong for iterative effects), or `after: ['pass-name']` for non-resource ordering. Imported textures remain caller-owned. `compiled.transientTextureCount` reports physical transient allocations after aliasing.

### Materials on world meshes

Custom shader materials can also be assigned to normal world entities. The renderer keeps its existing GPU culling, indirect instancing and shadow-map path. Entities are batched by geometry, texture **and material**, so entities using the same material remain instanced together.

```ts
import { WGSL_MESH_MATERIAL } from 'better-three-js';

const meshMaterial = await game.renderer.createMeshMaterial({
  label: 'tinted-world-mesh',
  uniformSize: 16,
  code: WGSL_MESH_MATERIAL,
});

meshMaterial.setUniforms(new Float32Array([1.0, 0.35, 0.12, 1.0]));
const crate = game.world.spawn(Cube, { at: [0, 1, 0], material: meshMaterial });
game.world.set(crate, { material: anotherMeshMaterial }); // safely moves its batch
```

A mesh material's WGSL uses the renderer's shared bindings: group 0 is the camera/shadow data, group 1 is the visible-instance list, instance storage, entity texture and sampler, and group 2 is the material's uniform at binding 0 plus any declared material texture/sampler bindings. Its vertex stage uses the built-in mesh vertex locations (position 0, normal 1, UV 2) and `@builtin(instance_index)` to read the instance transform. This preserves GPU-driven instancing; it is not a separate per-entity draw path. The material pipeline uses the same camera and batch bind-group layouts as the built-in renderer and defaults to depth-tested opaque rendering. Set blend/depth state explicitly for transparent materials.

The custom mesh shader is responsible for its own lighting and shadow sampling. Built-in shadow-map generation still includes these entities, but the default material does not automatically inherit the built-in fragment lighting shader.


### Particle effects

`game.vfx()` runs particle simulation and billboard drawing on the GPU. Emitters support bursts, continuous rates, prewarming, custom sprite textures, additive/alpha blending, optional depth sorting, rotation, spin and procedural turbulence.

```ts
const sparks = game.vfx({
  max: 100_000,
  shape: 'cone',
  coneAngle: Math.PI / 5,
  at: [0, 2, 0],
  spread: 0.4,
  velocity: [0, 5, 0],
  speed: 3,
  gravity: [0, -7, 0],
  drag: 0.8,
  life: [0.8, 1.8],
  size: [0.35, 0.02],
  rotation: [-Math.PI, Math.PI],
  spin: 4,
  turbulence: 1.2,
  color: [1, 0.65, 0.2, 1],
  colorEnd: [0.5, 0.05, 0, 0],
});
sparks.burst(5000);
// Optional: sparks.set({ active: false }); sparks.dispose();
```

Sphere, box and cone spawn distributions are available; cone direction is aligned to +Y. Rotation/spin/turbulence are per-emitter GPU parameters and reuse the existing compact particle record. Drag uses exponential decay for more stable behavior across variable frame times. Capacity is clamped to the active WebGPU storage-buffer and compute-dispatch limits. Particle simulation still scans the configured capacity each frame; choose a sensible `max` for the target device and benchmark on representative hardware.

### Nanite-style virtual geometry

`game.nanite(mesh, options)` turns a high-detail mesh into clusters and a chain of simpler LOD levels (vertex clustering). The error of each LOD level is the largest real vertex displacement from the full-detail mesh, tracked per vertex, and levels are picked to land close to the target triangle ratio. Each frame a compute shader culls clusters against the camera frustum and picks the coarsest LOD whose world-space error stays under `errorThreshold` pixels. Then one indirect draw paints every visible cluster. All geometry sits in storage buffers, so no vertex or index buffers are bound.

```ts
const shell = game.nanite(createMesh('Shell', geometry), {
  at: [0, 1.45, 0],
  color: 0xff8a3d,
  clusterSize: 48,   // triangles per cluster, 8..256 (default 64)
  levels: 4,         // LOD levels including full detail, 1..6 (default 4)
  ratio: 0.5,        // target triangle ratio per level (default 0.5)
  errorThreshold: 6, // screen-space error in pixels (default 2)
});
shell.set({ rot: [0.18, angle, 0] }); // move, rotate, scale, recolor or hide
// shell.triangles, shell.clusterCount, shell.lodCount, shell.lodTriangles
// shell.dispose()
```

`buildNaniteMesh(geometry, options)` exposes the pure CPU clustering/LOD builder for tests or pre-baking. Nanite clusters render depth into the shadow map with a matching shadow pipeline, so they receive shadows and cast shadows onto other geometry. The built-in Nanite shader shades with the scene light, ambient light and shadow map, and uses the one tint color. Geometry is static (no skinning or morph targets). Simplification uses seam-aware vertex clustering: vertices weld only with vertices they share a triangle edge with inside the same grid cell, so duplicated vertices at UV seams and hard edges stay separate and keep their own normals and UVs. Smooth areas still average per cell. Each Nanite object costs one compute pass and one draw call.

Set `debugLod: true` (or call `shell.set({ debugLod: true })`) to color each cluster by its chosen LOD level: green for full detail, then yellow, orange, red, magenta and blue for coarser levels. The docs site Nanite demo has a "LOD colors" button for this. The demo has 37,632 triangles, 4 LOD levels (37,632 / 18,744 / 9,175 / 4,423), `errorThreshold: 3.5` pixels and a camera that moves from distance 4 to 31: near is green, then yellow, orange and red as it moves out. Clusters switch one patch at a time, so the change is gradual.

### Animation and spatial queries

```js
const position = { x: 0, y: 0, z: 0 };
const tweens = new TweenManager();
tweens.add(position, { x: 10, y: 2, z: 0 }, {
  duration: 1.5,
  easing: easing.outCubic,
  onComplete: () => console.log('arrived'),
});
// Call once per fixed update:
tweens.update(dt);

const hit = raycastAabb([0, 2, 0], [0, -1, 0], [-1, 0, -1], [1, 1, 1]);
```

`Tween` supports delay, finite repeats, yoyo playback, easing and lifecycle callbacks. `TweenManager` owns multiple tweens. Spatial helpers provide AABB overlap/point tests and raycasts against AABBs and spheres. These are renderer-independent optional modules; they do not change the core bundle.

### Entity/component systems

```ts
import { ECSWorld, defineComponent } from 'better-three-js/ecs';

const Position = defineComponent<{ x: number; y: number; z: number }>('Position');
const world = new ECSWorld();
const player = world.createEntity();
world.addComponent(player, Position, { x: 0, y: 0, z: 0 });
const position = world.getComponent(player, Position);
```

The optional ECS provides typed component stores, multi-component queries, entity lifecycle management, and ordered systems. It is independent of the renderer and can be adopted alongside the existing `Game.world`.

### Grid pathfinding

```ts
import { NavigationGrid } from 'better-three-js/pathfinding';

const nav = new NavigationGrid(64, 64);
nav.setBlocked(12, 8);
const path = nav.findPath(0, 0, 30, 20, { diagonal: true });
```

A* returns a shortest grid path including both endpoints, or `null` when no route exists. Diagonal movement is optional and prevents corner cutting by default.

### 3D collision detection

```ts
import { CollisionWorld3D } from 'better-three-js/collision';

const collisions = new CollisionWorld3D();
const player = collisions.add({
  position: [0, 1, 0],
  shape: { type: 'sphere', radius: 0.5 },
  layer: 1,
  mask: 0b11,
});
collisions.add({
  position: [0, 0, 0],
  shape: { type: 'box', halfExtents: [5, 0.5, 5] },
  layer: 2,
});
const contacts = collisions.detect();
```

The collision module detects sphere/sphere, axis-aligned box/box, and sphere/box contacts. Layer/mask filtering is mutual: both colliders must opt into the other's layer. Contacts include a normal, point, and penetration depth. This is a detection foundation, not a full rigid-body solver; it does not apply forces, resolve impulses, or support rotated boxes. Detection currently uses a straightforward pairwise pass, suitable for small and medium collider counts.

### Scene serialization and persistence

```ts
import { createScene, SceneSerializer, saveScene, loadScene } from 'better-three-js/scene';

const scene = {
  ...createScene('level-one'),
  entities: [{
    id: 'player',
    name: 'Player',
    components: { Transform: { version: 1, data: { position: [0, 1, 0] } } },
  }],
};

const serializer = new SceneSerializer();
const json = serializer.stringify(scene);
const restored = serializer.parse(json);
saveScene('slot-1', restored);
const loaded = loadScene('slot-1');
```

Scene documents are renderer-independent JSON data. Entity IDs and parent links are validated; duplicate IDs, missing parents, cycles, unsafe object keys, circular values, non-finite numbers and oversized payloads are rejected. Configure byte, nesting-depth and entity-count limits. Register component schemas to validate data and migrate older component versions, and register explicit scene-format migrations.

Storage helpers accept injected Storage-compatible objects for tests and non-browser hosts, and return safe failure values when browser storage is unavailable or stored data is corrupt.

This serializes scene data; it does not automatically capture GPU resources, live renderer objects, callbacks, or the internal `Game.world`. Applications map runtime entities to and from the stable scene document format.

## Docs and demos

- Docs site and live playground: https://flamingphoenixofficial.github.io/Better-Three-js/\n- Live WGSL shader editor: https://flamingphoenixofficial.github.io/Better-Three-js/shader-playground.html
- The playground runs the library from source with uncapped frame pacing: spinning cube, textured cube, glTF model, 50,000 instanced cubes, VFX particles, a bloom + depth-of-field demo, a Nanite virtual geometry demo, and a small top-down game. The stats overlay shows real GPU-synced FPS.
- The WGSL shader playground has 13 editable examples and an uncapped live preview with compile timing.
- Benchmark numbers and method: [BENCHMARKS.md](./BENCHMARKS.md)

## Limits in 0.1

- Needs a browser with WebGPU. There is no WebGL fallback.
- glTF files are merged into one mesh with the first material's color and texture.
  Metallic-roughness maps, skinning and animation are not read yet.
- VFX particles are not depth-sorted by default. Additive blending is the default; for smoke and dust use `blend: 'alpha'`, and add `sort: true` to draw far particles first.
- Nanite geometry is static and uses one tint color. Simplification is vertex clustering, so it does not keep skinning, and UV seams and hard edges stay split rather than collapsing. Clusters under one triangle stay at full detail.
- Not in 0.1: 2D engine, visual editor, full physics, networking, publishing to npmjs.com or GitHub Packages.

## Develop

```bash
npm install
npm run dev            # site + playground at http://127.0.0.1:5173
npm run typecheck
npm run build          # dist/ (ES modules + .d.ts)
npm run check:size     # fails if the core passes 30 KB gzip
npm test               # tests of the built files
npm run bench          # 50,000-cube speed test vs three.js (needs Chrome)
npm run bench:vfx      # VFX particle tests with live FPS and stats (needs Chrome)
npm run bench:shaders  # WGSL compile, pipeline creation and GPU dispatch timings (needs Chrome/WebGPU)
npm run bench:size     # small-app bundle size vs three.js
npm run bench:lines    # top-down sample line count vs a three.js version
npm run build:site     # site/dist
npm run release -- 0.1.0   # build, commit dist/, create tag v0.1.0 (then: git push --follow-tags)
```

## GPU profiling and fair comparisons

`createGame({ uncapped: true })` removes the wait for the display refresh: each frame starts when `device.queue.onSubmittedWorkDone()` resolves for the previous one. The stats overlay then reports real frame throughput (for example 170 FPS on a simple scene) instead of a fixed display-rate 60. The canvas is still presented at the monitor refresh rate, so motion on screen stays limited by the display unless the browser allows uncapped presentation; uncapped mode measures what the CPU and GPU can actually produce. Use it for demos and profiling; leave it off for normal gameplay if you want frames to follow the display. Uncapped frames pause while the browser tab is hidden and resume when it becomes visible again; `game.dispose()` closes the loop's message channel.

The renderer exposes CPU encoding/submission time (`cpuMs`), timestamp-query GPU timings for culling, shadow and main passes (`gpuCullMs`, `gpuShadowMs`, `gpuMainMs`), total measured GPU time (`gpuMs`), active batch count and candidate instances submitted to culling. GPU timings are asynchronous and are available only when the adapter/device supports timestamp queries. The on-screen stats overlay reports the same breakdown.

`npm run bench` runs the same 50,000-cube scene in Better Three.js (WebGPU) and Three.js (WebGL), with shadows disabled, identical transforms and camera pose, a warm-up period, uncapped frame rate and alternating engine order. It reports median FPS/frame time across at least three runs, CPU render submission time, adapter/API, draw calls, batches, instances and triangles where available. Better Three.js GPU pass timings are reported separately; Three.js GPU timing is marked unavailable unless a timer-query implementation is added, so those GPU numbers must not be compared directly. Results are workload-, browser-, driver- and hardware-specific, not a universal engine ranking.

## License

MIT. See [LICENSE](./LICENSE).


## Environment map baking

The environment module converts a sampleable equirectangular (lat-long) texture into a GPU cube map with GGX-prefiltered roughness levels. Use the returned cube view and sampler with `createPbrMeshMaterial`:

```ts
import { createEnvironmentMap, createPbrMeshMaterial } from 'better-three-js';

const environment = await createEnvironmentMap(
  game.renderer.device,
  hdrTextureView,
  hdrSampler,
  { size: 256, sampleCount: 128 },
);
const material = await createPbrMeshMaterial(game.renderer, {
  environment: environment.view,
  environmentSampler: environment.sampler,
  metallic: 0.8,
  roughness: 0.24,
});
game.world.spawn(Cube, { at: [0, 0, 0], material });

// Release the environment when no material uses it anymore.
environment.destroy();
```

The input must already be uploaded as a sampleable 2D texture view; decoding HDR/EXR files and generating the source texture are application responsibilities. The bake currently uses an RGBA16F cube target and compute shaders, so adapters must support that storage texture format. Bake quality is controlled by cube size, mip count and GGX sample count. The first version is an explicit bake API, not an automatic asset pipeline.


## Renderer-managed post-processing

The renderer can own the final screen composite. Configure it once after creating the game; the scene is rendered to an internal sampleable color target, then composited to the canvas. The internal target tracks renderer resize automatically.

```ts
await game.renderer.configurePostProcessing({
  enabled: true,
  toneMapping: 'none',
  exposure: 1.05,
  vignette: 0.25,
  chromaticAberration: 0,
  // Bright pixels get a soft glow. `true` uses the defaults.
  bloom: { threshold: 0.6, knee: 0.25, strength: 0.9, radius: 1.6, passes: 3 },
  // Pixels away from the focus distance get blurred. Units are world units.
  depthOfField: { focusDistance: 9.5, focusRange: 5, maxBlur: 10 },
});
game.start();
```

Set `enabled: false` to return to the direct-to-canvas path. Every option is optional; bloom and depth of field are off unless you pass `true` or an options object, and calling `configurePostProcessing()` again replaces the settings and releases targets for effects you turn off.

- **Final composite**: exposure, ACES tone mapping (`toneMapping: 'aces'`), vignette and chromatic aberration in one fullscreen pass.
- **Bloom**: a bright-pass threshold with a soft knee, then `passes` blur pairs (horizontal and vertical Gaussian blur) at half resolution, then an additive composite. Options: `threshold` (0.7), `knee` (0.2), `strength` (0.6), `radius` (1.5) and `passes` (2, from 1 to 4).
- **Depth of field**: a 20-tap round blur driven by the scene depth, which the renderer passes in automatically. `focusDistance` (10) is the distance from the camera to the sharp plane, `focusRange` (6) is the distance over which blur reaches full size, and `maxBlur` (6) is the largest blur radius in pixels for a 1080-pixel-tall image, scaled with the render height.

Bloom and `toneMapping: 'aces'` are tuned for linear scene color. The built-in mesh and PBR shaders write display-referred color to the scene target, so with `toneMapping: 'none'` (the default) the composite leaves scene colors unchanged apart from the effects you enable. Avoid adding a second display transform in custom material shaders when you use ACES here.


### PBR material texture inputs

`createPbrMeshMaterial` now accepts optional material maps in addition to its base color and environment cube:

- `metallicRoughnessMap`: metallic in blue, roughness in green (glTF channel convention).
- `normalMap`: tangent-space normal map, with a derivative-built tangent frame.
- `occlusionMap`: ambient occlusion in red.
- `emissiveMap` and linear `emissiveFactor`.

Missing maps use the renderer's white texture and are disabled through uniform feature flags. These are GPU texture views, so applications remain responsible for decoding/uploading source images and handling their color spaces. Base color and emissive maps should be uploaded with the correct sRGB-to-linear workflow; metallic/roughness, normal and AO data are linear.
