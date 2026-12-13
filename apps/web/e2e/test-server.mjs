import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { sql } from 'drizzle-orm';
import { systemClock } from '../../api/dist/clock.js';
import { parseConfig } from '../../api/dist/config/env.js';
import { createDb, createPool } from '../../api/dist/db/client.js';
import { runMigrations } from '../../api/dist/db/migrate.js';
import { events, users } from '../../api/dist/db/schema.js';
import { createApp } from '../../api/dist/http/app.js';
import { hashPassword } from '../../api/dist/modules/auth/password.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDistDir = path.resolve(here, '../dist');
const port = Number(process.env['E2E_PORT'] ?? 4173);
const dbUrl =
  process.env['TEST_DATABASE_URL'] ??
  'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test';

const config = parseConfig({
  NODE_ENV: 'test',
  PORT: String(port),
  DATABASE_URL: dbUrl,
  TEST_DATABASE_URL: dbUrl,
  JWT_SECRET: 'e2e-integration-secret-key-at-least-32-chars',
  SESSION_TTL_HOURS: '24',
  APP_ORIGIN: `http://127.0.0.1:${port}`,
  TRUST_PROXY_HOPS: '0',
  FEW_LEFT_THRESHOLD: '20',
  RESERVATION_TTL_SECONDS: process.env['RESERVATION_TTL_SECONDS'] ?? '480',
});

const pool = createPool(dbUrl, 20);
const db = createDb(pool);

await runMigrations(db);
await pool.query('TRUNCATE TABLE bookings, reservations, events, users RESTART IDENTITY CASCADE');

const adminPasswordHash = await hashPassword('AdminPass123!');
await db.insert(users).values({
  name: 'Site Admin',
  email: 'admin@ticketcraft.local',
  passwordHash: adminPasswordHash,
  role: 'admin',
});

await db.insert(events).values({
  code: 'TC-E2E-1',
  name: 'Monsoon Acoustic Gala',
  description: 'Real database-backed featured event for end-to-end verification.',
  venue: 'NCPA Tata Theatre',
  city: 'Mumbai',
  category: 'concert',
  startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  pricePaise: 150_000,
  capacity: 40,
  imageUrl: '/images/events/monsoon-acoustic-gala.webp',
  isFeatured: true,
});

// Sanity-check DB connectivity before serving
await db.execute(sql`SELECT 1`);

const hostApp = express();
const apiApp = createApp({ db, clock: systemClock, config });
hostApp.use(apiApp);
hostApp.use(express.static(webDistDir));
hostApp.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(webDistDir, 'index.html'));
});

const server = hostApp.listen(port, '127.0.0.1', () => {
  process.stdout.write(`E2E_SERVER_READY http://127.0.0.1:${port}\n`);
});

const shutdown = async () => {
  server.close();
  await pool.end();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
