# Benchmarks and targets

Measured on one laptop: Intel Iris(R) Xe Graphics (Gen-12LP, built-in GPU), Windows, Chrome headless
on the real GPU (not SwiftShader), 1264 x 709 viewport, 17 Dec 2026.
Run `npm run bench` (needs Chrome; set `CHROME_PATH` if Chrome is not found),
`npm run bench:size` and `npm run bench:lines` to repeat these numbers.

| Target | Result | Status |
| --- | --- | --- |
| Smaller core: small game under 30 KB gzip | 13.17 KB gzip (three.js: 125.70 KB, 0.10x) | Met |
| Easier API: sample game at most half the lines of three.js | 63 lines vs 191 lines (0.33x) | Met |
| Faster with many objects: 50,000 instanced cubes, 60 FPS on a mid-range laptop | 301 FPS (3.34 ms/frame) vs three.js 442 FPS (2.27 ms/frame) | 60 FPS met; three.js is faster in this scene |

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
| Better-Three-js (core entry, no extra modules) | 38.1 KB | 13.17 KB |
| three.js | 516.4 KB | 125.70 KB |

The library's own budget check (`npm run check:size`) reports `dist/index.js` at 12.03 KB gzip
(budget 30 KB).

## Lines of code

`bench/lines.mjs` counts non-blank, non-comment lines in two versions of the top-down game:
`bench/samples/b3-topdown.js` (63 lines) and `bench/samples/three-topdown.js` (191 lines).
Both versions have the same features: five walls, circle-vs-box collision, five gems, WASD and
arrow keys, gamepad stick, touch joystick on the left half, pickup tone on Web Audio, best score
in localStorage, HUD, and a follow camera. Both pages were built and opened in Chrome with no
errors, and screenshots show the same scene. The b3 version also gets shadows from the default
light; the three.js version has none.
