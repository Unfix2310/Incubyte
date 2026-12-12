import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb } from './helpers/db.js';

describe('IP rate limiting & trust proxy (S15)', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('ip limiter: /api/auth/* returns 429 RATE_LIMITED with Retry-After after 20 attempts; disabled in test mode', async () => {
    // Disabled when NODE_ENV=test
    const testApp = createApp({ db, clock, config: makeTestConfig({ NODE_ENV: 'test' }) });
    for (let i = 0; i < 22; i += 1) {
      const r = await request(testApp)
        .post('/api/auth/login')
        .set(CSRF_HEADERS)
        .send({ email: 'nobody@example.com', password: 'Password123!' });
      expect(r.status).toBe(401);
    }

    // Enabled when NODE_ENV=development
    const devApp = createApp({ db, clock, config: makeTestConfig({ NODE_ENV: 'development' }) });
    for (let i = 0; i < 20; i += 1) {
      const r = await request(devApp)
        .post('/api/auth/login')
        .set(CSRF_HEADERS)
        .send({ email: 'nobody@example.com', password: 'Password123!' });
      expect(r.status).toBe(401);
    }

    const blocked = await request(devApp)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('ip limiter: general /api/* returns 429 after 300 attempts', async () => {
    const devApp = createApp({ db, clock, config: makeTestConfig({ NODE_ENV: 'development' }) });
    for (let i = 0; i < 300; i += 1) {
      const r = await request(devApp).get('/api/events');
      expect(r.status).toBe(200);
    }

    const blocked = await request(devApp).get('/api/events');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('trust proxy: X-Forwarded-For respected when TRUST_PROXY_HOPS=1 and ignored when 0', async () => {
    const proxiedApp = createApp({
      db,
      clock,
      config: makeTestConfig({ NODE_ENV: 'development', TRUST_PROXY_HOPS: '1' }),
    });

    for (let i = 0; i < 20; i += 1) {
      const r = await request(proxiedApp)
        .post('/api/auth/login')
        .set(CSRF_HEADERS)
        .set('X-Forwarded-For', '203.0.113.10')
        .send({ email: 'nobody@example.com', password: 'Password123!' });
      expect(r.status).toBe(401);
    }

    const blockedIp = await request(proxiedApp)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(blockedIp.status).toBe(429);

    // Different client IP via proxy stays unblocked
    const otherIp = await request(proxiedApp)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(otherIp.status).toBe(401);

    // TRUST_PROXY_HOPS=0 ignores spoofed X-Forwarded-For headers
    const directApp = createApp({
      db,
      clock,
      config: makeTestConfig({ NODE_ENV: 'development', TRUST_PROXY_HOPS: '0' }),
    });
    for (let i = 0; i < 20; i += 1) {
      const r = await request(directApp)
        .post('/api/auth/login')
        .set(CSRF_HEADERS)
        .set('X-Forwarded-For', `198.51.100.${i + 1}`)
        .send({ email: 'nobody@example.com', password: 'Password123!' });
      expect(r.status).toBe(401);
    }
    const spoofedBlocked = await request(directApp)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .set('X-Forwarded-For', '198.51.100.250')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(spoofedBlocked.status).toBe(429);
  });
});
