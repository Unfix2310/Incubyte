import fs from 'node:fs';
import path from 'node:path';
import { AppError, ERROR_CODES } from '@ticketcraft/shared';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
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
import { createReservationsRouter } from '../modules/reservations/routes.js';
import { errorMiddleware } from './errors.js';
import { createResolveAuth, rejectAuthError } from './middleware/auth.js';
import { createCsrfMiddleware } from './middleware/csrf.js';

export interface AppDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  generateBookingRef?: BookingRefGenerator;
  webDistDir?: string | undefined;
}

function createIpLimiter(options: { windowMs: number; limit: number; message: string }) {
  const retryAfterSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: false,
    legacyHeaders: true,
    validate: false,
    handler: (_req, res) => {
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(ERROR_CODES.RATE_LIMITED).json({
        error: {
          code: 'RATE_LIMITED',
          message: options.message,
          details: { retryAfterSeconds },
        },
      });
    },
  });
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

  if (deps.config.NODE_ENV !== 'test') {
    app.use(
      '/api/auth',
      createIpLimiter({
        windowMs: 15 * 60 * 1000,
        limit: 20,
        message: 'Too many authentication attempts. Try again later.',
      }),
    );
    app.use(
      '/api',
      createIpLimiter({
        windowMs: 60 * 1000,
        limit: 300,
        message: 'Too many requests. Please slow down.',
      }),
    );
  }

  app.use(createResolveAuth(deps));
  app.use(createCsrfMiddleware(deps.config));
  app.use(rejectAuthError);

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
  app.use('/api/reservations', createReservationsRouter({ ...deps, generateBookingRef }));
  app.use('/api/admin', createAdminRouter(deps));

  app.use('/api', (_req, _res, next) => {
    next(new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Endpoint not found.'));
  });

  if (deps.webDistDir) {
    const distDir = path.resolve(deps.webDistDir);
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      app.use(
        express.static(distDir, {
          index: false,
          setHeaders(res, filePath) {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );

      app.use((req, res, next) => {
        if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
          next();
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexPath);
      });
    }
  }

  app.use(errorMiddleware);

  return app;
}
