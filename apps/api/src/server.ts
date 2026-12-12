import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemClock } from './clock.js';
import type { AppConfig } from './config/env.js';
import { loadConfig } from './config/env.js';
import { createDb, createPool } from './db/client.js';
import { createApp } from './http/app.js';

export interface StartServerOptions {
  port?: number;
  webDistDir?: string;
}

export interface StartedServer {
  server: Server;
  port: number;
  close: () => Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultWebDistDir = path.resolve(here, '../../web/dist');

export async function startServer(
  overrideConfig?: AppConfig,
  options: StartServerOptions = {},
): Promise<StartedServer> {
  const config = overrideConfig ?? loadConfig();
  const pool = createPool(config.DATABASE_URL);
  const db = createDb(pool);
  const app = createApp({
    db,
    clock: systemClock,
    config,
    webDistDir: options.webDistDir ?? defaultWebDistDir,
  });

  const listenPort = options.port ?? config.PORT;
  const server = await new Promise<Server>((resolve, reject) => {
    const srv = app.listen(listenPort, () => resolve(srv));
    srv.on('error', reject);
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr !== null ? addr.port : listenPort;

  return {
    server,
    port: boundPort,
    close: async () => {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      await pool.end();
    },
  };
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const repoRoot = path.resolve(here, '../../..');
  try {
    process.loadEnvFile?.(path.join(repoRoot, '.env'));
  } catch {
    // .env is optional when variables come from the environment
  }
  const config = loadConfig();
  const started = await startServer(config);
  process.stdout.write(`TicketCraft listening on http://localhost:${started.port}\n`);

  let shuttingDown = false;
  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write(`Received ${signal}, shutting down...\n`);
    await started.close();
    process.exit(0);
  }
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}
