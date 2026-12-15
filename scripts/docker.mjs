#!/usr/bin/env node
// Cross-platform Docker build/deploy helpers for PipeDraw.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const [command = 'help', ...rest] = process.argv.slice(2);
const image = process.env.PIPEDRAW_IMAGE || 'pipedraw:local';
const port = process.env.PORT || '7400';

function run(argv) {
  const r = isWin
    ? spawnSync(argv.join(' '), { cwd: root, stdio: 'inherit', shell: true })
    : spawnSync(argv[0], argv.slice(1), { cwd: root, stdio: 'inherit' });
  if (r.error) {
    console.error(`[docker] ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function compose(argv) { run(['docker', 'compose', ...argv]); }

function build() {
  const noCache = rest.includes('--no-cache') ? ['--no-cache'] : [];
  console.log(`[docker] Building image ${image} ...`);
  run(['docker', 'build', '-t', image, ...noCache, '.']);
}

function up() {
  const buildArg = rest.includes('--no-build') ? [] : ['--build'];
  console.log('[docker] Starting PipeDraw + MySQL ...');
  compose(['up', '-d', ...buildArg]);
  console.log(`[docker] App URL: http://localhost:${port}`);
  console.log(`[docker] MySQL: localhost:${process.env.MYSQL_PORT || '3306'} (user: pipedraw)`);
}

function down() {
  const volumes = rest.includes('-v') || rest.includes('--volumes') ? ['-v'] : [];
  compose(['down', ...volumes]);
}

function logs() {
  const follow = rest.includes('--no-follow') ? [] : ['-f'];
  compose(['logs', ...follow]);
}

async function waitHealthy() {
  const deadline = Date.now() + 60_000;
  console.log(`[docker] Waiting for http://localhost:${port}/api/health ...`);
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://localhost:${port}/api/health`);
      if (r.ok) { console.log('[docker] Service is healthy.'); return; }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  console.warn('[docker] Health check timed out; check "npm run docker:logs".');
}

function help() {
  console.log(`PipeDraw Docker helpers

Usage:
  npm run docker -- <command> [options]

Commands:
  build [--no-cache]       Build the ${image} image locally
  up [--no-build]          Build (unless --no-build) and start app + MySQL in background
  down [-v]                Stop containers (add -v to remove the MySQL volume)
  restart                  Restart running containers without rebuilding
  logs [--no-follow]       Tail container logs
  ps                       Show container status
  config                   Validate docker-compose.yml
  deploy                   Build, start, and wait for the health endpoint

Environment overrides:
  PIPEDRAW_IMAGE           Docker image tag (default: pipedraw:local)
  PORT                     Host port for the app (default: 7400)
  MYSQL_PORT               Host port for MySQL (default: 3306)
  MYSQL_ROOT_PASSWORD      MySQL root password
  DB_PASSWORD              MySQL app-user password
  DB_NAME                  Database name
  COMPOSE_DB_HOST          DB host used inside Compose (default: mysql)
  JENKINS_URL / USER / TOKEN  Optional Jenkins Linter settings
`);
}

switch (command) {
  case 'build': build(); break;
  case 'up': up(); break;
  case 'down': down(); break;
  case 'restart': compose(['restart']); break;
  case 'logs': logs(); break;
  case 'ps': compose(['ps']); break;
  case 'config': compose(['config']); break;
  case 'deploy':
    build();
    up();
    await waitHealthy();
    break;
  case 'help':
  default: help(); break;
}
