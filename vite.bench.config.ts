import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Benchmark pages that compare the library with three.js on the same scene.
export default defineConfig({
  root: 'bench',
  base: '/',
  resolve: {
    alias: [
      { find: /^better-three-js\/physics$/, replacement: src('modules/physics.ts') },
      { find: /^better-three-js\/audio$/, replacement: src('modules/audio.ts') },
      { find: /^better-three-js\/save$/, replacement: src('modules/save.ts') },
      { find: /^better-three-js\\/shaders$/, replacement: src('modules/shaders.ts') },
      { find: /^better-three-js$/, replacement: src('index.ts') },
    ],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rolldownOptions: {
      // The sample pages run for their side effects; the package sets sideEffects: false.
      treeshake: { moduleSideEffects: true },
      input: {
        main: file('./bench/index.html'),
        vfx: file('./bench/vfx.html'),
        shaders: file('./bench/shaders.html'),
        samples: file('./bench/samples/index.html'),
      },
    },
  },
  server: { host: '127.0.0.1', port: 5174 },
  preview: { host: '127.0.0.1', port: 4174 },
});
