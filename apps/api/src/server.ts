import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemClock } from './clock.js';
import { loadConfig } from './config/env.js';
import { createDb, createPool } from './db/client.js';
import { createApp } from './http/app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

try {
  process.loadEnvFile?.(path.join(repoRoot, '.env'));
} catch {
  // .env is optional when variables come from the environment
}

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const db = createDb(pool);
const webDistDir = path.resolve(here, '../../web/dist');

const app = createApp({
  db,
  clock: systemClock,
  config,
  webDistDir,
});

const server = app.listen(config.PORT, () => {
  process.stdout.write(`TicketCraft listening on http://localhost:${config.PORT}\n`);
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write(`Received ${signal}, shutting down...\n`);
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
