# Changelog

## v0.1.7 - 2026-12-24

- Nanite LOD error is now measured as real per-vertex displacement from the full-detail mesh, and LOD levels are chosen by binary search for the triangle count closest to the target ratio. Levels now shrink at an even pace with smaller error steps.
- The Nanite demo uses `errorThreshold: 3.5` pixels and a wider camera path, so near views stay at full detail while mid and far views move smoothly through yellow, orange and red.

## v0.1.6 - 2026-12-24

- Nanite LOD simplification is now seam-aware: vertices weld only along triangle edges inside a grid cell, so hard edges and UV seams survive simplification with their own normals and UVs. LOD error estimates are more conservative.
- New Nanite `debugLod` option colors each cluster by its chosen LOD level. The docs site Nanite demo has a "LOD colors" toggle.
- New tests for UV seams, hard edges and the `debugLod` parameter.
- Nanite objects now cast shadows: a shadow pipeline renders depth for visible clusters into the shadow map, so other geometry receives shadows from them. The shadow pass also runs when only Nanite objects are visible.
- New test for the Nanite shadow draw.

## v0.1.5 - 2026-12-24

- Uncapped mode pauses while the browser tab is hidden and resumes when it is visible again, so the docs site does not keep the GPU busy in the background.
- `Loop.dispose()` (called by `game.dispose()`) closes the message channel ports.
- Cleaned up a literal in the noise shader example.
- New Nanite-style virtual geometry system: `game.nanite(mesh, options)` and `renderer.createNanite()`. A pure builder (`buildNaniteMesh`) splits meshes into triangle clusters and vertex-clustering LOD levels; a compute shader culls clusters and picks the LOD on the GPU by screen-space error, then one indirect draw paints all visible clusters from storage buffers. New `better-three-js` exports: `Nanite`, `buildNaniteMesh`, `NaniteOptions`, `NaniteBuildOptions`, `NaniteMeshData`. New Nanite demo and feature card on the docs site.
- New tests for the Nanite builder and runtime.

## v0.1.4 - 2026-12-24

Shader toolkit, examples and uncapped frame rate:

- Shader toolkit (`better-three-js/shaders`) adds `WGSL_FBM` (`b3Fbm`, `b3Ridged`, `b3Warp`), `WGSL_SDF` (`b3Rotate2D`, `b3SdCircle`, `b3SdBox`, `b3SdSegment`, `b3Smin`, `b3Smax`), `WGSL_PALETTE` (`b3Palette`, `b3SrgbToLinear`, `b3LinearToSrgb`) and `b3CellRandom` / `b3Voronoi` in `WGSL_NOISE`.
- New `WGSL_SHADER_EXAMPLES`: 13 runnable fragment shaders (Aurora, Plasma, Noise field, Fractal clouds, Voronoi cells, Metaballs, Raymarched orbs, Mandelbrot zoom, Warp tunnel, Lava flow, Kaleidoscope, Starfield, Synthwave grid).
- Live WGSL playground rebuilt around the examples: preset list with descriptions, all helper chunks added automatically, compile timing, Ctrl+Enter to compile, Copy source, and an uncapped preview with a live FPS readout.
- New `createGame({ uncapped: true })`: frames start when the GPU finishes the last one, so the stats overlay shows real throughput instead of a fixed 60 FPS. The docs site playground and the shader preview use it.
- New tests for the helper chunks and examples.

## v0.1.3 - 2026-12-24

Post-processing, new modules and polish:

- Managed post-processing (`game.renderer.configurePostProcessing()`) now includes **bloom** and **depth of field** together with ACES tone mapping, exposure, vignette and chromatic aberration.
  - `bloom`: bright-pass threshold with a soft knee, half-resolution horizontal/vertical Gaussian blur pairs, then an additive composite. Options: `threshold`, `knee`, `strength`, `radius`, `passes` (1 to 4).
  - `depthOfField`: scene-depth blur around a focus distance in world units, with a 20-tap golden-angle spiral blur. Options: `focusDistance`, `focusRange`, `maxBlur` (scaled to the render height).
  - Options are validated; bloom and depth of field are off by default, so the default renderer path is unchanged. Intermediate targets resize with the renderer and are released when an effect is turned off.
- New playground demo "Bloom + DOF".
- VFX: new `texture` option for particle sprites. RGB tints the particle and alpha cuts its shape; the default is the soft round glow. The texture can be changed later with `set({ texture })`.
- VFX: new `sort: true` option depth-sorts particles back to front before drawing (GPU bucket sort with 2048 depth buckets), so alpha-blended smoke overlaps in the right order.
- VFX test page: new "Smoke (depth-sorted)" and "Textured sparks" scenarios.
- New modules merged since v0.1.2, each with its own entry point: entity-component system (`ecs`), A* navigation grid (`pathfinding`), 3D collision queries (`collision`), scene serialization (`scene`), tweens and easing (`animation`), ray and bounding-volume queries (`spatial`), shader material system (`materials`), metallic-roughness PBR materials (`pbr`), environment map baking (`environment`), render graph (`render-graph`), WGSL shader toolkit (`shaders`) and custom fullscreen/compute passes (`post-processing`).
- New live WGSL shader playground page, shader benchmarks and updated docs.
- Fixed: the demo site and game loop now clamp frame time steps to zero or more, so the first frame can no longer throw "Tween delta must be finite and non-negative".
- Fixed: the README PBR spawn example now uses `at: [0, 0, 0]`.

## v0.1.2 - 2026-12-18

GPU VFX (particles) and the VFX test suite:

- New `game.vfx(options)` particle emitters. A compute shader simulates particles and builds a visible list; a single indirect draw paints soft billboards. Additive and alpha blending, gravity, drag, spawn spread, size and color fade over life, `set()`, `burst()`, `clear()`, `prewarm()`, `dispose()` and a live particle count.
- `Stats` now shows live particles and GPU pass time (when the device has `timestamp-query`). `renderer.gpuMs` holds the GPU time of the main pass.
- VFX test page (`bench/vfx.html`) and runner (`npm run bench:vfx`): 11 scenarios, each with live on-screen FPS, frame time, 1% low, GPU pass time, particle counts, draw calls and objects. Frame rate counts completed GPU frames.
- The playground has a new VFX particles demo; the docs and README list the new API.
- New tests for the VFX emitter logic in `tests/vfx.test.mjs` (22 tests in total).

## v0.1.1 - 2026-12-18

Review fixes:

- World: a child spawned before its parent now follows the parent, parent rotations apply correctly, and parent loops are ignored.
- Game: the canvas keeps its CSS size when the window shrinks; `dispose()` releases the WebGPU device and removes an auto-created canvas.
- Site demo: W moves up-screen, audio unlocks on the first key, tap or gamepad button, drag orbits the third-person demos, a slow glTF load does not leak into a later demo, and the URL hash switches demos.
- The main entry now exports `World` and the math helpers (already in the bundle).
- New tests for world transforms and math (16 tests in total).
- Benchmark pages and scripts (`bench/`), and `BENCHMARKS.md` with the measured numbers.

## v0.1.0 - 2026-12-17

First version.

- WebGPU renderer written from scratch: instanced batches, compute-shader culling, indirect draws, directional shadow map.
- Data-oriented scene with parent/child transforms.
- Built-in top-down orbit and third-person follow cameras.
- Keyboard, mouse, touch stick and gamepad input.
- Fixed-step game loop and stats overlay (FPS, frame time, objects, draw calls).
- glTF 2.0 loader (.gltf and .glb).
- Optional modules: physics, audio, save, assets, glTF.
- Docs site and demo playground on GitHub Pages.
- GitHub-native use: npm from a version tag, esm.sh from a tag, jsDelivr, and release assets.
