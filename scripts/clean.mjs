#!/usr/bin/env node
// Remove generated build and release artifacts.
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targets = ['server/dist', 'web/dist', 'release'];

for (const rel of targets) {
  const abs = resolve(root, rel);
  if (!abs.startsWith(root)) continue;
  rmSync(abs, { recursive: true, force: true });
  console.log(`[clean] Removed ${rel}/`);
}
