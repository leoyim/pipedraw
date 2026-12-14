#!/usr/bin/env node
// Production build: server -> server/dist, web -> web/dist.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

for (const pkg of ['server', 'web']) {
  if (!existsSync(join(root, pkg, 'node_modules'))) {
    console.error(`[build] Missing ${pkg}/node_modules. Run "npm run setup" first.`);
    process.exit(1);
  }
}

function run(step, args) {
  console.log(`\n[build] ${step}`);
  const r = isWin
    ? spawnSync(`npm ${args.join(' ')}`, { cwd: root, stdio: 'inherit', shell: true })
    : spawnSync('npm', args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const started = Date.now();
run('Building server (TypeScript -> server/dist) ...', ['--prefix', 'server', 'run', 'build']);
run('Building web (Vite -> web/dist) ...', ['--prefix', 'web', 'run', 'build']);

console.log(`\n[build] Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
console.log('[build] Start the production server with: npm start');
