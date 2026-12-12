import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from './config/env.js';
import { loadConfig } from './config/env.js';

export interface StartServerOptions {
  port?: number;
  webDistDir?: string;
}

export interface StartedServer {
  server: Server;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(
  _overrideConfig?: AppConfig,
  _options?: StartServerOptions,
): Promise<StartedServer> {
  throw new Error('not implemented');
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '../../..');
  try {
    process.loadEnvFile?.(path.join(repoRoot, '.env'));
  } catch {
    // .env is optional
  }
  const config = loadConfig();
  const started = await startServer(config);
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
