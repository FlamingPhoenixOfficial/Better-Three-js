// Compares the minified + gzipped size of a small app built with the
// Better-Three-js core (no extra modules) against the same app built with three.js.
import { build } from 'vite';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));

async function measure(name, entry, alias = []) {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    resolve: { alias },
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      // Keep the exported start() of the sample app (the package sets sideEffects: false).
      rollupOptions: { input: entry, preserveEntrySignatures: 'strict' },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  let code = '';
  const chunks = [];
  for (const out of outputs) {
    for (const item of out.output) {
      if (item.type !== 'chunk') continue;
      code += item.code;
      chunks.push(`${item.fileName} ${(item.code.length / 1024).toFixed(1)} KB`);
    }
  }
  const gz = gzipSync(Buffer.from(code), { level: 9 }).length;
  console.log(`${name.padEnd(17)} ${(code.length / 1024).toFixed(1).padStart(7)} KB raw  ${(gz / 1024).toFixed(2).padStart(6)} KB gzip  (${chunks.join(', ')})`);
  return { name, raw: code.length, gzip: gz };
}

const alias = [{ find: /^better-three-js$/, replacement: at('../src/index.ts') }];
const b3 = await measure('better-three-js', at('./size/b3-app.js'), alias);
const three = await measure('three.js', at('./size/three-app.js'));
console.log(`\nRatio: ${(b3.gzip / three.gzip).toFixed(2)}x of three.js`);
console.log(`Better-Three-js core: ${(b3.gzip / 1024).toFixed(2)} KB gzip (budget 30 KB)`);
