import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));
const site = (path: string) => fileURLToPath(new URL(`./site/${path}`, import.meta.url));

// Docs site and demo playground, deployed to GitHub Pages from main.
// Renderer-independent modules are aliased too, so the public feature labs
// exercise the exact TypeScript source shipped by the package.
export default defineConfig(({ command, isPreview }) => ({
  root: 'site',
  base: command === 'serve' && !isPreview ? '/' : '/Better-Three-js/',
  resolve: {
    alias: [
      { find: /^better-three-js\/physics$/, replacement: src('modules/physics.ts') },
      { find: /^better-three-js\/audio$/, replacement: src('modules/audio.ts') },
      { find: /^better-three-js\/save$/, replacement: src('modules/save.ts') },
      { find: /^better-three-js\/assets$/, replacement: src('modules/assets.ts') },
      { find: /^better-three-js\/gltf$/, replacement: src('gltf.ts') },
      { find: /^better-three-js\/animation$/, replacement: src('modules/animation.ts') },
      { find: /^better-three-js\/spatial$/, replacement: src('modules/spatial.ts') },
      { find: /^better-three-js\/ecs$/, replacement: src('modules/ecs.ts') },
      { find: /^better-three-js\/pathfinding$/, replacement: src('modules/pathfinding.ts') },
      { find: /^better-three-js\/collision$/, replacement: src('modules/collision.ts') },
      { find: /^better-three-js\/scene$/, replacement: src('modules/scene.ts') },
      { find: /^better-three-js\/shaders$/, replacement: src('modules/shaders.ts') },
      { find: /^better-three-js\/materials$/, replacement: src('modules/materials.ts') },
      { find: /^better-three-js\/render-graph$/, replacement: src('modules/render-graph.ts') },
      { find: /^better-three-js\/pbr$/, replacement: src('modules/pbr.ts') },
      { find: /^better-three-js\/post-processing$/, replacement: src('modules/post-processing.ts') },
      { find: /^better-three-js\/environment$/, replacement: src('modules/environment.ts') },
      { find: /^better-three-js\/automatic-post-processing$/, replacement: src('modules/automatic-post-processing.ts') },
      { find: /^better-three-js$/, replacement: src('index.ts') },
    ],
  },
  build: {
    outDir: 'dist', emptyOutDir: true, target: 'es2022',
    rolldownOptions: { input: { main: site('index.html'), shaderPlayground: site('shader-playground.html') } },
  },
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
}));
