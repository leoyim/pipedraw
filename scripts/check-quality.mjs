#!/usr/bin/env node
// Dependency-free repository quality checks used locally and in GitHub Actions.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fails = [];
const passes = [];

function pass(msg) { passes.push(msg); }
function fail(msg) { fails.push(msg); }
function read(rel) { return readFileSync(resolve(root, rel), 'utf8'); }
function exists(rel) { return existsSync(resolve(root, rel)); }

// 1. JSON / configuration parseability
const jsonFiles = [
  'package.json', 'server/package.json', 'web/package.json',
  'server/package-lock.json', 'web/package-lock.json',
  'server/tsconfig.json', 'web/tsconfig.json',
];
for (const f of jsonFiles) {
  try { JSON.parse(read(f)); pass(`JSON valid: ${f}`); }
  catch (e) { fail(`Invalid JSON: ${f} — ${e.message}`); }
}

// 2. Required files exist
for (const f of ['Dockerfile', 'docker-compose.yml', '.dockerignore', 'assets/logo.png', 'web/public/logo.png', 'README.md', 'README.en.md']) {
  if (exists(f)) pass(`Exists: ${f}`); else fail(`Missing: ${f}`);
}

// 3. README image references resolve locally
for (const f of ['README.md', 'README.en.md']) {
  const text = read(f);
  const refs = [
    ...[...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]),
    ...[...text.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]),
  ].filter((p) => !/^https?:\/\//.test(p));
  for (const ref of refs) {
    const local = ref.replace(/^\.\//, '');
    if (exists(local)) pass(`${f}: image ${local}`); else fail(`${f}: missing image ${local}`);
  }
}

// 4. No stale placeholders or old logo references in public docs
const docFiles = ['README.md', 'README.en.md', 'documentation/README.md', 'documentation/zh/BRANDING.md', 'documentation/en/BRANDING.md'];
for (const f of docFiles) {
  const text = read(f);
  if (/PLACEHOLDER\s*:|<!--[^>]*PLACEHOLDER|预留位置|<your-org>|logo\.svg|logo-mark\.svg|logo\.jpg/i.test(text)) {
    fail(`${f}: stale placeholder or old logo reference`);
  } else pass(`${f}: no stale placeholders`);
}
const webFiles = ['web/index.html', 'web/src/App.vue'];
for (const f of webFiles) {
  const text = read(f);
  if (text.includes('/logo.png')) pass(`${f}: uses /logo.png`); else fail(`${f}: missing /logo.png reference`);
}

// 5. Sanitized DB defaults (no personal credentials committed)
const dbCfg = read('server/src/db/index.ts');
if (/DB_USER\s*\|\|\s*'root'/.test(dbCfg) && /DB_PASSWORD\s*\|\|\s*''/.test(dbCfg)) {
  pass('DB defaults are sanitized');
} else fail('server/src/db/index.ts contains non-default DB credentials');

// 6. Ignored directories and files must not be tracked
let tracked = null;
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
} catch { /* not a git checkout */ }
if (tracked) {
  const forbidden = tracked.filter((f) => /(^|\/)(docs|\.workbuddy|node_modules|dist|release)(\/|$)/.test(f) || f === '.env');
  if (forbidden.length === 0) pass('No ignored paths are tracked');
  else fail(`Ignored paths tracked: ${forbidden.join(', ')}`);
} else pass('Git index check skipped (not a git checkout)');

console.log(`[quality] ${passes.length} checks passed`);
for (const p of passes) console.log(`  ✓ ${p}`);
if (fails.length) {
  console.error(`[quality] ${fails.length} check(s) failed:`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('[quality] all checks passed');
