#!/usr/bin/env node
// Install dependencies for both packages (server + web).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

for (const pkg of ['server', 'web']) {
  const dir = resolve(root, pkg);
  if (!existsSync(resolve(dir, 'package.json'))) continue;
  console.log(`\n[setup] Installing dependencies for ${pkg} ...`);
  const r = isWin
    ? spawnSync(`npm install --prefix ${pkg}`, { cwd: root, stdio: 'inherit', shell: true })
    : spawnSync('npm', ['install', '--prefix', pkg], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

console.log('\n[setup] Done. Copy .env.example to .env (or server/.env) and configure your database/Jenkins.');
