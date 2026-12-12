import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { errorMiddleware } from '../src/http/errors.js';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb } from './helpers/db.js';

describe('HTTP error handling middleware', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns 400 VALIDATION_ERROR on malformed JSON request bodies', async () => {
    const app = createApp({ db, clock, config });

    const res = await request(app)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .set('Content-Type', 'application/json')
      .send('{"email": "broken');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Malformed JSON request body.',
      },
    });
  });

  it('returns 500 INTERNAL_ERROR without leaking stack trace or internal error messages', () => {
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const logError = vi.fn();

    errorMiddleware(
      new Error('sensitive-connection-string-leak'),
      { log: { error: logError } } as unknown as Parameters<typeof errorMiddleware>[1],
      { status } as unknown as Parameters<typeof errorMiddleware>[2],
      vi.fn(),
    );

    expect(logError).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    });
  });
});
