// Counts non-blank, non-comment lines in the two top-down samples.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = (p) => fileURLToPath(new URL(p, import.meta.url));

function count(path) {
  const text = readFileSync(path, 'utf8');
  let inBlock = false;
  let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    let s = raw.trim();
    if (!s) continue;
    if (inBlock) {
      const end = s.indexOf('*/');
      if (end === -1) continue;
      s = s.slice(end + 2).trim();
      inBlock = false;
      if (!s) continue;
    }
    while (s.startsWith('/*')) {
      const end = s.indexOf('*/', 2);
      if (end === -1) { inBlock = true; s = ''; break; }
      s = s.slice(end + 2).trim();
    }
    if (!s) continue;
    if (s.startsWith('//')) continue;
    n++;
  }
  return n;
}

const b3 = count(file('./samples/b3-topdown.js'));
const three = count(file('./samples/three-topdown.js'));
console.log(`Better-Three-js top-down sample: ${b3} lines`);
console.log(`three.js top-down sample:        ${three} lines`);
const ratio = b3 / three;
console.log(`Ratio: ${ratio.toFixed(2)}x of the three.js version (target: 0.50x or less)`);
process.exit(ratio <= 0.5 ? 0 : 1);
