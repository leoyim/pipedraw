// Minimal zero-dependency .env loader. Existing process.env values always win.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [
  resolve(process.cwd(), '.env'),
  resolve(here, '../.env'),
  resolve(here, '../../.env'),
];

for (const file of candidates) {
  if (!existsSync(file)) continue;
  try {
    const text = readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const m = line.match(/^([\w.-]+)\s*=\s*(.*)$/);
      if (!m) continue;
      const key = m[1];
      let value = m[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      } else {
        const comment = value.indexOf(' #');
        if (comment >= 0) value = value.slice(0, comment).trim();
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    /* ignore unreadable .env files */
  }
}
