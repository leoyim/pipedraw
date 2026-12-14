#!/usr/bin/env node
// Prepare a local release bundle (checks + test + build + staging + archive).
// This script NEVER pushes commits, tags, or publishes to GitHub.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const flags = new Set(process.argv.slice(2));
const skipChecks = flags.has('--skip-checks');
const skipTests = skipChecks || flags.has('--skip-tests');
const skipBuild = skipChecks || flags.has('--skip-build');
const noArchive = flags.has('--no-archive');

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const version = String(pkg.version ?? '');
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`[release] Invalid semver version in package.json: "${version}"`);
  process.exit(1);
}

function run(label, cmd, args, cwd = root) {
  console.log(`\n[release] ${label}`);
  const r = isWin
    ? spawnSync([cmd, ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
    : spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`[release] Failed: ${label}`);
    process.exit(r.status ?? 1);
  }
}

if (skipTests) console.log('[release] Skipping tests (--skip-tests/--skip-checks).');
else run('Running test suite (npm test) ...', 'npm', ['test']);

if (skipBuild) console.log('[release] Skipping build (--skip-build/--skip-checks).');
else run('Building server + web ...', 'node', ['scripts/build.mjs']);

for (const required of ['server/dist/server.js', 'web/dist/index.html']) {
  if (!existsSync(resolve(root, required))) {
    console.error(`[release] Missing build output: ${required}. Build first or omit --skip-build.`);
    process.exit(1);
  }
}

const releaseRoot = resolve(root, 'release');
const stageName = `pipedraw-v${version}`;
const stageDir = resolve(releaseRoot, stageName);
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

function copy(rel) {
  const src = resolve(root, rel);
  if (!existsSync(src)) return;
  const dst = resolve(stageDir, rel);
  mkdirSync(dirname(dst), { recursive: true });
  cpSync(src, dst, { recursive: true });
}

// Runtime bundle: compiled server + built web + production manifests/docs
copy('server/dist');
copy('server/package.json');
copy('server/package-lock.json');
copy('web/dist');
for (const f of ['README.md', 'README.en.md', 'LICENSE', '.env.example', 'Dockerfile', 'docker-compose.yml']) copy(f);
copy('documentation');
copy('assets');

writeFileSync(
  resolve(stageDir, 'RELEASE.md'),
  [
    `# PipeDraw v${version}`,
    '',
    `Prepared at: ${new Date().toISOString()}`,
    '',
    '## Run from this bundle',
    '',
    '1. Install production dependencies: `cd server && npm ci --omit=dev`',
    '2. Configure environment variables (see `.env.example`) and make sure MySQL is reachable.',
    '3. Start: `node server/dist/server.js` — the server exposes the API and serves `web/dist` on `PORT` (default 7400).',
    '',
    'Or use Docker from the repository root: `docker compose up -d --build`.',
    '',
  ].join('\n'),
);

let archiveRel = null;
if (!noArchive) {
  const archiveName = `${stageName}.tar.gz`;
  rmSync(resolve(releaseRoot, archiveName), { force: true });
  console.log(`\n[release] Packing ${archiveName} ...`);
  const tar = isWin
    ? spawnSync(`tar -czf ${archiveName} ${stageName}`, { cwd: releaseRoot, stdio: 'inherit', shell: true })
    : spawnSync('tar', ['-czf', archiveName, stageName], { cwd: releaseRoot, stdio: 'inherit' });
  if (tar.status === 0) {
    archiveRel = `release/${archiveName}`;
    const hash = createHash('sha256').update(readFileSync(resolve(releaseRoot, archiveName))).digest('hex');
    writeFileSync(resolve(releaseRoot, `${archiveName}.sha256`), `${hash}  ${archiveName}\n`);
    console.log(`[release] sha256: ${hash}`);
  } else {
    console.warn('[release] tar unavailable or failed; keeping the staged directory only.');
  }
}

console.log(`\n[release] Staged bundle: ${relative(root, stageDir)}`);
if (archiveRel) console.log(`[release] Archive: ${archiveRel} (+ .sha256)`);
console.log(`
[release] Nothing was pushed or published. When you are ready to publish on GitHub:
  git add -A && git commit -m "release: v${version}"
  git tag -a v${version} -m "PipeDraw v${version}"
  git push origin main --tags
  gh release create v${version}${archiveRel ? ` ${archiveRel}` : ''} --title "PipeDraw v${version}" --generate-notes
`);
