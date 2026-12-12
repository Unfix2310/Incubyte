import express, { type Express } from 'express';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';

export interface AppDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createApp(_deps: AppDeps): Express {
  const app = express();
  app.get('/api/health', (_req, res) => {
    res.status(501).json({ status: 'not implemented' });
  });
  return app;
}
