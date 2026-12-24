# Benchmarks and targets

Measured on one laptop: Intel Iris(R) Xe Graphics (Gen-12LP, built-in GPU), Windows, Chrome headless
on the real GPU (not SwiftShader), 1264 x 709 viewport, 17-18 Dec 2026.
Run `npm run bench` (needs Chrome; set `CHROME_PATH` if Chrome is not found),
`npm run bench:vfx`, `npm run bench:shaders`, `npm run bench:size` and `npm run bench:lines` to repeat these numbers.

| Target | Result | Status |
| --- | --- | --- |
| Smaller core: small game under 30 KB gzip | 29.61 KB gzip (three.js: 125.70 KB, 0.24x) | Met |
| Easier API: sample game at most half the lines of three.js | 63 lines vs 191 lines (0.33x) | Met |
| Faster with many objects: 50,000 instanced cubes, 60 FPS on a mid-range laptop | 301 FPS (3.34 ms/frame) vs three.js 442 FPS (2.27 ms/frame) | 60 FPS met; three.js is faster in this scene |
| VFX capacity: 1,000,000 additive particles at 60 FPS on a mid-range laptop | 94.4 FPS average at 1,000,000; 60.9 FPS average at 2,000,000 (3 runs) | Met |

## Updated profiling and comparison harness

The renderer now exposes:
- `cpuMs`: CPU time spent encoding and submitting the frame.
- `gpuCullMs`, `gpuShadowMs`, `gpuMainMs`: asynchronous timestamp-query measurements for the culling compute pass, shadow pass and main render pass.
- `gpuMs`: sum of the measured cull, shadow and main passes.
- `activeBatchCount` and `submittedInstances`: active mesh batches and candidate instances submitted to GPU culling (not the post-cull visible count).

Timestamp profiling is available only when the adapter supports `timestamp-query`. The main-pass measurement includes VFX drawing; VFX simulation compute is not included in the three-pass breakdown. CPU time is a submission/encoding measurement, not a complete JavaScript frame cost.

The updated `npm run bench` harness alternates engine order, runs at least three valid samples per engine, and reports medians rather than averages. It records CPU render submission time, adapter/API, draw calls, batches, instances and triangles when available. The scene keeps the same 50,000 cube transforms, camera pose, lights and no-shadow setting for both engines. The comparison is WebGPU versus Three.js WebGL on the same browser/hardware; it remains workload-specific.

The new runner reports Better-Three-js GPU timestamp measurements when available. It currently marks Three.js GPU time unavailable rather than comparing WebGPU timestamp queries with an absent WebGL timer query. Do not interpret the two APIs' GPU measurements as directly comparable. The published figures below are the historical measured spot-checks from the previous runner; CI only validates builds and tests and does not generate new hardware benchmark numbers. Run the harness locally to publish a new hardware result set.

## 50,000 instanced cubes

`bench/index.html` draws the same scene in both engines: 50,000 instanced cubes on a wave terrain
(same positions, colors and scale), the same rotating camera formula, fov 55, shadows off,
one ambient light and one directional light, full-window canvas at pixel ratio 1.
- Better-Three-js: `createGame` + 50,000 `world.spawn(Cube, ...)`, one draw call with compute culling.
- three.js: `WebGLRenderer` (antialias off) + `InstancedMesh(BoxGeometry, MeshLambertMaterial, 50000)`,
  instance matrices and colors set once.

Method: 2 s warmup, then count `requestAnimationFrame` ticks for 5 s. Chrome ran with
`--disable-frame-rate-limit --disable-gpu-vsync` so 60 Hz vsync does not hide the headroom.
Three runs per engine, same browser:

| Engine | Run 1 | Run 2 | Run 3 | Average |
| --- | --- | --- | --- | --- |
| Better-Three-js | 309.3 FPS | 296.0 FPS | 298.0 FPS | 301.1 FPS |
| three.js | 424.5 FPS | 458.1 FPS | 444.3 FPS | 442.3 FPS |

Both pages were checked by screenshot: each draws the terrain. The three.js canvas first sat
below the unused canvas and read 55 FPS; after both engines shared one canvas it read 424-458 FPS.
Setup time varied a lot run to run (b3 0.3-1.3 s, three 1.2-5.8 s) and is not a reliable number.
Frame rate is counted in the page with `requestAnimationFrame`; time spent inside the GPU was not
timed separately. Treat the numbers as a spot check, not a lab result.

## Core size

`bench/size.mjs` builds one small app (lit ground plane and a turning cube on a game loop) with each
library: Vite production build, minified, gzip level 9.

| Build | Raw | Gzip |
| --- | --- | --- |
| Better-Three-js (core entry, no extra modules) | 105.4 KB | 29.61 KB |
| three.js | 516.4 KB | 125.70 KB |

The VFX code lives in the core entry because `Game.vfx()` calls it, and the core entry also exports
the material, render-graph, PBR and post-processing systems. The small-app bundle grew from 18.17 KB
to 29.61 KB gzip after depth-sorted VFX, sprite textures, the post-processing stack (bloom and
depth of field), the uncapped loop and the Nanite virtual geometry system (with shadows and
seam-aware LODs) were added. The shader helper chunks and examples live in the `shaders` entry
and are not part of the core entry; bundlers drop them when unused. The library's own budget
check (`npm run check:size`) reports `dist/index.js` at 24.53 KB gzip (budget 30 KB).

## Lines of code

`bench/lines.mjs` counts non-blank, non-comment lines in two versions of the top-down game:
`bench/samples/b3-topdown.js` (63 lines) and `bench/samples/three-topdown.js` (191 lines).
Both versions have the same features: five walls, circle-vs-box collision, five gems, WASD and
arrow keys, gamepad stick, touch joystick on the left half, pickup tone on Web Audio, best score
in localStorage, HUD, and a follow camera. Both pages were built and opened in Chrome with no
errors, and screenshots show the same scene. The b3 version also gets shadows from the default
light; the three.js version has none.

## VFX particles

`npm run bench:vfx` builds `bench/vfx.html` and runs 14 VFX scenarios in headless Chrome on the
real GPU with uncapped frame rate. Open the page in a normal browser to watch a scenario with a
live panel: FPS, frame time, 1% low, GPU pass time, live particles, draw calls, objects,
resolution and adapter. The tests are:

- **Spark fountain**: 25,000 additive sparks from one emitter, three cubes, orbiting camera.
- **Textured sparks**: 25,000 additive sparks with a star sprite from `game.createTexture()`.
- **Fireworks (12 emitters)**: 12 emitters x 8,000 capacity (96,000 max); a burst of 8,000 fires
every 0.22 s at a random spot and color.
- **Smoke (alpha blend)**: 40,000 large alpha-blended puffs (heavy overdraw).
- **Smoke (depth-sorted)**: the same 40,000 puffs with `sort: true` (GPU bucket sort, far to near).
- **Battle scene (mixed)**: 287 shadowed cubes + 3 emitters (90,000 particles) + orbiting camera.
- **Vortex (spin + turbulence)**: 250,000 additive particles with randomized rotation, continuous spin and procedural force-field turbulence.
- **Scale runs** (`10k` ... `2m`): one saturated additive emitter with N sparks in a sphere
(radius 10), orbiting top-down camera. Two draw calls in total (ground + emitter).

The runner uses 2.5 s warmup and 5 s measure per test. Three runs per scenario (one separate run,
then two with `RUNS=2`):

| Scenario | Live particles at end (3 runs) | Run 1 | Run 2 | Run 3 | Average | GPU pass avg |
| --- | --- | --- | --- | --- | --- | --- |
| Spark fountain | 24,955-25,000 / 25,000 | 563.1 | 778.1 | 468.6 | 603.3 FPS | 0.71 ms |
| Fireworks (12 emitters) | 25,365-46,236 / 96,000 | 365.1 | 411.0 | 409.5 | 395.2 FPS | 0.93 ms |
| Smoke (alpha blend) | 39,889-39,991 / 40,000 | 191.4 | 191.5 | 109.5 | 164.1 FPS | 3.95 ms |
| Battle scene (mixed) | 89,726-89,956 / 90,000 | 250.5 | 333.4 | 314.2 | 299.4 FPS | 1.39 ms |
| 10,000 particles | 9,928-9,992 / 10,000 | 643.9 | 386.1 | 356.1 | 462.0 FPS | 0.44 ms |
| 50,000 particles | 49,835-49,992 / 50,000 | 599.4 | 375.0 | 797.8 | 590.7 FPS | 0.49 ms |
| 100,000 particles | 99,793-100,000 / 100,000 | 515.9 | 524.7 | 446.7 | 495.8 FPS | 0.83 ms |
| 250,000 particles | 249,765-249,982 / 250,000 | 375.7 | 259.3 | 166.8 | 267.3 FPS | 2.23 ms |
| 500,000 particles | 488,867-500,000 / 500,000 | 211.6 | 151.0 | 165.9 | 176.2 FPS | 2.67 ms |
| 1,000,000 particles | 998,992-1,000,000 / 1,000,000 | 108.6 | 84.7 | 89.8 | 94.4 FPS | 6.46 ms |
| 2,000,000 particles | 1,994,159-2,000,000 / 2,000,000 | 73.1 | 53.0 | 56.7 | 60.9 FPS | 6.83 ms |

How the numbers are made:

- **FPS** counts completed frames. Each frame submits GPU work, and a frame counts when
`GPUQueue.onSubmittedWorkDone()` resolves during the 5 s window. The runner also prints the
`requestAnimationFrame` tick rate, because rAF can run ahead of the GPU when the queue is deep
(in the smoke run it read 224 FPS while completed frames were 192 FPS).
- **1% low** is the 99th percentile of the time between completed frames. It was unstable
across runs (2,000,000 particles: 5.2-26.5 FPS), so the table leaves it out.
- **GPU pass** is the main render pass timed with WebGPU timestamp queries (the adapter supports
`timestamp-query`). The particle simulation compute pass runs before it, so frame time can be
higher than GPU pass time (2,000,000 particles: 16.7 ms frame vs 6.8 ms GPU pass).
- **Live particles** are read back from the GPU indirect draw arguments after the queue drains.
Fireworks hold fewer than 96,000 because bursts fire at different times.

On this laptop, 2,000,000 additive particles averaged 60.9 FPS (just around the 60 FPS target) and
1,000,000 averaged 94.4 FPS. A full scene with 287 shadowed cubes and 90,000 particles averaged
299.4 FPS. The largest visual load is the alpha-blended smoke: 40,000 large puffs at 164.1 FPS,
because fill rate (overdraw), not particle count, sets the cost there. Run-to-run spread was large
(10,000 particles: 356-644 FPS; 2,000,000: 53-73 FPS), likely from GPU clock changes and headless
scheduling, so treat these as a spot check. Screenshots were checked for sparks, textured sparks,
fireworks, smoke, smoke-sorted, battle, 100k, 1m and 2m.

### Depth-sorted smoke

`sort: true` adds a bucket sort with 2048 depth buckets over the live particles. Each frame it
runs six small compute passes (clear, depth range, count, prefix sum, scatter, gather) and does not
pad to a power of two, so sorted emitters have the same `max` limit as normal emitters. Particles
in the same bucket keep an arbitrary order; the bucket width is the depth range divided by 2047.
Three runs of the `smoke-sorted` scenario:

| Run | Avg FPS | 1% low | ms/frame | GPU pass |
| --- | --- | --- | --- | --- |
| 1 | 182.7 | 62.9 | 5.47 | 3.51 ms |
| 2 | 80.3 | 21.3 | 12.45 | 8.13 ms |
| 3 | 188.1 | 59.9 | 5.32 | 3.43 ms |

Average 150.4 FPS, against 113.4 FPS for the earlier bitonic sort and 164.1 FPS for the same
smoke without sorting. In back-to-back runs on the same machine, sorted smoke measured 166.6 vs
153.5 FPS and 174.1 vs 183.5 FPS, so the sort cost is now close to the run-to-run spread. Sorting
is opt-in and is meant for alpha-blended emitters where overlap order matters.

The sort order was checked by reading the GPU buffers back: 38,069 live particles, all indices
unique, depths from 30.70 (first) down to 17.48 (last), and the largest backward depth step was
0.0064, under one bucket width (0.0065).

## WGSL shader compilation and dispatch benchmark

`npm run bench:shaders` builds `bench/shaders.html` and runs a headless Chrome WebGPU benchmark.
It compiles independent WGSL variants with structured compiler diagnostics, creates compute pipelines
asynchronously, warms the pipelines, then measures GPU-queue completion for dispatches that process
65,536 elements each. The JSON output reports total/median/p95 shader-module compilation time,
pipeline creation time and median/p95 completed-dispatch time, along with the adapter name.

The benchmark is intended for repeatable local comparisons on the same browser, driver and adapter.
It does not publish a universal performance number: shader compilation is highly driver-dependent,
and queue-completion timing includes submission and synchronization overhead. Set `CHROME_PATH`,
`VARIANTS` or `DISPATCHES` to customize the run. WebGPU and a hardware adapter are required.
