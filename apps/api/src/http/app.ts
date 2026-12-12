import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';

export interface AppDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.get('/api/health', async (_req, res) => {
    try {
      await deps.db.execute(sql`SELECT 1`);
      res.status(200).json({ status: 'ok', db: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', db: 'unreachable' });
    }
  });

  return app;
}
