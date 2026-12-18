# Changelog

## Unreleased

- VFX: new `texture` option for particle sprites. RGB tints the particle and alpha cuts its shape; the default is the soft round glow. The texture can be changed later with `set({ texture })`.
- VFX: new `sort: true` option depth-sorts particles back to front before drawing (GPU bucket sort with 2048 depth buckets), so alpha-blended smoke overlaps in the right order.
- VFX test page: new "Smoke (depth-sorted)" and "Textured sparks" scenarios.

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
