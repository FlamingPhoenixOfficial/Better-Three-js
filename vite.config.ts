import { defineConfig } from 'vite';

// Library build. One ES-module file per entry point, plus .d.ts files from tsc.
export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      formats: ['es'],
      entry: {
        index: 'src/index.ts',
        physics: 'src/modules/physics.ts',
        audio: 'src/modules/audio.ts',
        save: 'src/modules/save.ts',
        assets: 'src/modules/assets.ts',
        gltf: 'src/gltf.ts',
        animation: 'src/modules/animation.ts',
        spatial: 'src/modules/spatial.ts',
        ecs: 'src/modules/ecs.ts',
        pathfinding: 'src/modules/pathfinding.ts',
        collision: 'src/modules/collision.ts',
        scene: 'src/modules/scene.ts',
        shaders: 'src/modules/shaders.ts',
        materials: 'src/modules/materials.ts',
        'render-graph': 'src/modules/render-graph.ts',
        pbr: 'src/modules/pbr.ts',
        'post-processing': 'src/modules/post-processing.ts',
        environment: 'src/modules/environment.ts',
        'automatic-post-processing': 'src/modules/automatic-post-processing.ts',
      },
      fileName: (_format, entryName) => `${entryName}.js`,
    },
  },
});
