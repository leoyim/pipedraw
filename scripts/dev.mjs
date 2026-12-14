#!/usr/bin/env node
// Run backend (tsx watch, :7400) and frontend (Vite, :7401) together.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

for (const pkg of ['server', 'web']) {
  if (!existsSync(join(root, pkg, 'node_modules'))) {
    console.error(`[dev] Missing ${pkg}/node_modules. Run "npm run setup" first.`);
    process.exit(1);
  }
}

console.log('[dev] Starting PipeDraw dev environment');
console.log('[dev]   API : http://localhost:7400');
console.log('[dev]   Web : http://localhost:7401  (/api proxied to :7400)');

const targets = [
  { name: 'server', args: ['--prefix', 'server', 'run', 'dev'] },
  { name: 'web', args: ['--prefix', 'web', 'run', 'dev'] },
];

let shuttingDown = false;

const children = targets.map(({ name, args }) => {
  const child = isWin
    ? spawn(`npm ${args.join(' ')}`, [], {
      cwd: root,
      stdio: ['ignore', 'inherit', 'inherit'],
      shell: true,
      env: process.env,
    })
    : spawn('npm', args, {
      cwd: root,
      stdio: ['ignore', 'inherit', 'inherit'],
      env: process.env,
    });
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`[dev] ${name} exited (${signal ?? `code ${code}`})`);
    shutdown(code ?? 1);
  });
  child.on('error', (err) => {
    if (shuttingDown) return;
    console.error(`[dev] Failed to start ${name}: ${err.message}`);
    shutdown(1);
  });
  return child;
});

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.pid) continue;
    try {
      if (isWin) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      /* process may already be gone */
    }
  }
  setTimeout(() => process.exit(code), 250);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
