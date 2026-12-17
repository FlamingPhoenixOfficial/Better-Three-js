// One-command release: build, check size, bump version, update changelog,
// commit the built dist/ files, and create a version tag.
// Run: npm run release -- 0.1.0   (or: npm run release -- patch|minor|major)
// It does not push. Push with: git push --follow-tags

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });
const capture = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8' }).trim();

const args = process.argv.slice(2).filter((a) => a !== '--');
const target = args[0];
if (!target) {
  console.error('Usage: npm run release -- <version|patch|minor|major>');
  process.exit(1);
}

// 1. Clean tracked files (ignored files such as dist/ do not count).
if (capture('git status --porcelain --untracked-files=no')) {
  console.error('Tracked files have uncommitted changes. Commit or stash them first.');
  process.exit(1);
}

// 2. Build and check the gzip budget.
run('npm run build');
run('npm run check:size');
run('npm test');

// 3. Work out the new version.
const pkgPath = resolve(root, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const cur = pkg.version.split('.').map(Number);
let next;
if (/^\d+\.\d+\.\d+$/.test(target)) {
  next = target;
} else if (target === 'patch') {
  next = `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
} else if (target === 'minor') {
  next = `${cur[0]}.${cur[1] + 1}.0`;
} else if (target === 'major') {
  next = `${cur[0] + 1}.0.0`;
} else {
  console.error(`Bad version "${target}". Use x.y.z or patch|minor|major.`);
  process.exit(1);
}
const tag = `v${next}`;
if (capture(`git tag --list ${tag}`)) {
  console.error(`Tag ${tag} already exists. Version tags never move.`);
  process.exit(1);
}

// 4. Update package.json and CHANGELOG.md (keep hand-written notes for this version).
pkg.version = next;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
const changelogPath = resolve(root, 'CHANGELOG.md');
const oldLog = readFileSync(changelogPath, 'utf8');
if (!oldLog.includes(`## ${tag}`)) {
  const date = new Date().toISOString().slice(0, 10);
  const entry = `## ${tag} - ${date}\n\n- Release ${tag}.\n\n`;
  const body = oldLog.replace(/^# Changelog\n\n/, '');
  writeFileSync(changelogPath, `# Changelog\n\n${entry}${body}`);
}

// 5. Commit (with the built dist/ files) and tag.
run('git add package.json CHANGELOG.md');
run('git add -f dist');
run(`git commit -m "release: ${tag}"`);
run(`git tag ${tag}`);

console.log(`\nCreated ${tag} with dist/ inside.`);
console.log('Next step (you run it): git push --follow-tags');
