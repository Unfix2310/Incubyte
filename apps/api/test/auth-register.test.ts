import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/auth/register', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock();
  const config = makeTestConfig();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('register: creates user with role=user and returns user without password hash', async () => {
    const app = createApp({ db, clock, config });
    const res = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      role: 'user',
    });
    expect(res.body.user.id).toEqual(expect.any(String));
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('register: ignores role/isAdmin sent in the body', async () => {
    const app = createApp({ db, clock, config });
    const res = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Sneaky User',
      email: 'sneaky@example.com',
      password: 'Password123!',
      role: 'admin',
      isAdmin: true,
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
  });

  it('register: normalizes email; duplicate (any case) → 409 EMAIL_TAKEN', async () => {
    const app = createApp({ db, clock, config });
    const first = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav',
      email: '  Aarav@Example.COM ',
      password: 'Password123!',
    });
    expect(first.status).toBe(201);
    expect(first.body.user.email).toBe('aarav@example.com');

    const dup = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav Two',
      email: 'AARAV@example.com',
      password: 'Password123!',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('register: two parallel registrations of one email → one 201, one 409', async () => {
    const app = createApp({ db, clock, config });
    const payload = {
      name: 'Race User',
      email: 'race@example.com',
      password: 'Password123!',
    };
    const [r1, r2] = await Promise.all([
      request(app).post('/api/auth/register').set(CSRF_HEADERS).send(payload),
      request(app).post('/api/auth/register').set(CSRF_HEADERS).send(payload),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it.each([
    ['password <8', { name: 'Aarav', email: 'a@b.com', password: 'short' }],
    ['password >128', { name: 'Aarav', email: 'a@b.com', password: 'x'.repeat(129) }],
    ['name empty', { name: '   ', email: 'a@b.com', password: 'Password123!' }],
    ['bad email', { name: 'Aarav', email: 'not-an-email', password: 'Password123!' }],
  ])('register: rejects %s', async (_label, body) => {
    const app = createApp({ db, clock, config });
    const res = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('register: sets HttpOnly SameSite=Lax cookie; Secure when NODE_ENV=production', async () => {
    const devApp = createApp({ db, clock, config: makeTestConfig({ NODE_ENV: 'test' }) });
    const devRes = await request(devApp).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Dev User',
      email: 'dev@example.com',
      password: 'Password123!',
    });
    expect(devRes.status).toBe(201);
    const devCookie = devRes.headers['set-cookie']?.[0] ?? '';
    expect(devCookie).toContain('tc_session=');
    expect(devCookie).toContain('HttpOnly');
    expect(devCookie).toContain('SameSite=Lax');
    expect(devCookie).not.toContain('Secure');

    const prodApp = createApp({ db, clock, config: makeTestConfig({ NODE_ENV: 'production' }) });
    const prodRes = await request(prodApp).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Prod User',
      email: 'prod@example.com',
      password: 'Password123!',
    });
    expect(prodRes.status).toBe(201);
    const prodCookie = prodRes.headers['set-cookie']?.[0] ?? '';
    expect(prodCookie).toContain('__Host-tc_session=');
    expect(prodCookie).toContain('HttpOnly');
    expect(prodCookie).toContain('SameSite=Lax');
    expect(prodCookie).toContain('Secure');
  });
});
