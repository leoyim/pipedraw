import './env.js';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initDb, closeDb } from './db/index.js';
import { documentsRouter } from './routes/documents.js';
import { convertRouter, validateHandler } from './routes/convert.js';
import { componentsRouter } from './routes/components.js';
import { getJenkinsStatus } from './jenkins/client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 7400);

app.use(cors());
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', async (_req, res) => {
  const jenkins = await getJenkinsStatus();
  res.json({ status: 'ok', jenkins });
});

app.use('/api/documents', documentsRouter);
app.use('/api/convert', convertRouter);
app.use('/api/components', componentsRouter);
app.post('/api/validate', validateHandler);

// Production: serve the built web frontend from web/dist (or WEB_DIST_DIR).
const webDist = process.env.WEB_DIST_DIR
  ? path.resolve(process.env.WEB_DIST_DIR)
  : path.resolve(here, '../../web/dist');

if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(webDist, 'index.html'));
  });
  console.log(`[server] Serving web UI from ${webDist}`);
} else {
  console.log(`[server] Web build not found at ${webDist}; running in API-only mode.`);
}

async function main() {
  try {
    await initDb();
    console.log('[db] MySQL initialized (schema + builtin component seed).');
  } catch (err) {
    console.error('[db] MySQL init failed; starting in degraded mode (components/convert APIs work, document APIs unavailable):', (err as Error).message);
  }
  app.listen(PORT, () => {
    console.log(`[server] PipeDraw backend listening on http://localhost:${PORT}`);
  });
}

process.on('SIGINT', async () => { await closeDb(); process.exit(0); });
process.on('SIGTERM', async () => { await closeDb(); process.exit(0); });

main();
