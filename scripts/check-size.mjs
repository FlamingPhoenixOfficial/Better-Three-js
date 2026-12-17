// Size budget check: fails when the core bundle passes the gzip limit.
// Run: node scripts/check-size.mjs

import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CORE_BUDGET = 30 * 1024; // 30 KB gzip

const entries = ['index', 'physics', 'audio', 'save', 'assets', 'gltf'];
let failed = false;

for (const name of entries) {
  const file = resolve(root, 'dist', `${name}.js`);
  if (!existsSync(file)) {
    console.error(`Missing build output: dist/${name}.js (run "npm run build" first)`);
    failed = true;
    continue;
  }
  const buf = readFileSync(file);
  const gz = gzipSync(buf, { level: 9 }).length;
  const kb = (gz / 1024).toFixed(2);
  console.log(`dist/${name}.js  ${(buf.length / 1024).toFixed(1)} KB  ->  ${kb} KB gzip`);
  if (name === 'index' && gz > CORE_BUDGET) {
    console.error(`Core bundle is ${kb} KB gzip. Budget is ${CORE_BUDGET / 1024} KB.`);
    failed = true;
  }
}

const dts = resolve(root, 'dist', 'index.d.ts');
if (!existsSync(dts)) {
  console.error('Missing type declarations: dist/index.d.ts');
  failed = true;
}

if (failed) process.exit(1);
console.log(`Size check passed. Core budget: ${CORE_BUDGET / 1024} KB gzip.`);
