import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('CSRF middleware', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock();
  const config = makeTestConfig({ APP_ORIGIN: 'http://localhost:5173' });

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('csrf: POST without X-Requested-With and without Authorization → 403 CSRF_REJECTED', async () => {
    const app = createApp({ db, clock, config });
    const res = await request(app).post('/api/auth/register').send({
      name: 'No Csrf',
      email: 'nocsrf@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_REJECTED');
  });

  it('csrf: foreign Origin → 403; Sec-Fetch-Site cross-site → 403; same-origin passes', async () => {
    const app = createApp({ db, clock, config });

    const foreignOrigin = await request(app)
      .post('/api/auth/register')
      .set(CSRF_HEADERS)
      .set('Origin', 'https://evil.example.com')
      .send({ name: 'Evil', email: 'evil@example.com', password: 'Password123!' });
    expect(foreignOrigin.status).toBe(403);
    expect(foreignOrigin.body.error.code).toBe('CSRF_REJECTED');

    const crossSite = await request(app)
      .post('/api/auth/register')
      .set(CSRF_HEADERS)
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ name: 'Cross', email: 'cross@example.com', password: 'Password123!' });
    expect(crossSite.status).toBe(403);
    expect(crossSite.body.error.code).toBe('CSRF_REJECTED');

    const sameOrigin = await request(app)
      .post('/api/auth/register')
      .set(CSRF_HEADERS)
      .set('Origin', 'http://localhost:5173')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ name: 'Good', email: 'good@example.com', password: 'Password123!' });
    expect(sameOrigin.status).toBe(201);
  });

  it('csrf: only a successfully authenticated Bearer request skips the CSRF check', async () => {
    const app = createApp({ db, clock, config });

    const badBearerNoCsrf = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer invalid-token');
    expect(badBearerNoCsrf.status).toBe(403);
    expect(badBearerNoCsrf.body.error.code).toBe('CSRF_REJECTED');

    const badBearerWithCsrf = await request(app)
      .post('/api/auth/logout')
      .set(CSRF_HEADERS)
      .set('Authorization', 'Bearer invalid-token');
    expect(badBearerWithCsrf.status).toBe(401);
    expect(badBearerWithCsrf.body.error.code).toBe('UNAUTHENTICATED');

    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Bearer User',
      email: 'bearer@example.com',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    const validBearerNoCsrf = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(validBearerNoCsrf.status).toBe(204);
  });
});
