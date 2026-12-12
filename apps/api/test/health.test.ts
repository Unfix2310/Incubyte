import request from 'supertest';
import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { systemClock } from '../src/clock.js';
import { parseConfig } from '../src/config/env.js';
import { createDb } from '../src/db/client.js';
import { createApp } from '../src/http/app.js';
import { createTestDb } from './helpers/db.js';

const testConfig = parseConfig({
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  APP_ORIGIN: 'http://localhost:5173',
});

describe('GET /api/health', () => {
  const { pool, db } = createTestDb();

  afterAll(async () => {
    await pool.end();
  });

  it('health: reports db ok', async () => {
    const app = createApp({ db, clock: systemClock, config: testConfig });
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok' });
  });

  it('health: returns 503 when db unreachable', async () => {
    const badPool = new Pool({
      connectionString: 'postgres://ticketcraft:ticketcraft@127.0.0.1:59999/ticketcraft_test',
      connectionTimeoutMillis: 200,
    });
    const badDb = createDb(badPool);
    try {
      const app = createApp({ db: badDb, clock: systemClock, config: testConfig });
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(503);
      expect(res.body).toEqual({ status: 'error', db: 'unreachable' });
    } finally {
      await badPool.end();
    }
  });
});
