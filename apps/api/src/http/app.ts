import compression from 'compression';
import cookieParser from 'cookie-parser';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';
import { createAdminRouter } from '../modules/admin/routes.js';
import { createAuthRouter } from '../modules/auth/routes.js';
import {
  defaultGenerateBookingRef,
  type BookingRefGenerator,
} from '../modules/bookings/reference.js';
import { createBookingsRouter } from '../modules/bookings/routes.js';
import { createEventsRouter } from '../modules/events/routes.js';
import { errorMiddleware } from './errors.js';
import { createResolveAuth } from './middleware/auth.js';
import { createCsrfMiddleware } from './middleware/csrf.js';

export interface AppDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  generateBookingRef?: BookingRefGenerator;
  webDistDir?: string | undefined;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.set('trust proxy', deps.config.TRUST_PROXY_HOPS);

  const logger = pino({
    level: deps.config.NODE_ENV === 'test' ? 'silent' : 'info',
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  });
  app.use(pinoHttp({ logger }));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '50kb' }));
  app.use(createResolveAuth(deps));
  app.use(createCsrfMiddleware(deps.config));

  app.get('/api/health', async (_req, res) => {
    try {
      await deps.db.execute(sql`SELECT 1`);
      res.status(200).json({ status: 'ok', db: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', db: 'unreachable' });
    }
  });

  const generateBookingRef = deps.generateBookingRef ?? defaultGenerateBookingRef;

  app.use('/api/auth', createAuthRouter(deps));
  app.use('/api/events', createEventsRouter({ ...deps, generateBookingRef }));
  app.use('/api/bookings', createBookingsRouter(deps));
  app.use('/api/admin', createAdminRouter(deps));

  app.use(errorMiddleware);

  return app;
}
