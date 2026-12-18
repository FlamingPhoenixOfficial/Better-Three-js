# Changelog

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
