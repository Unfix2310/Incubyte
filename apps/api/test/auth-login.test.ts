import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/http/app.js';
import * as passwordModule from '../src/modules/auth/password.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/auth/login', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock();
  const config = makeTestConfig();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('login: valid credentials → 200, cookie, token in body', async () => {
    const app = createApp({ db, clock, config });
    await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      password: 'Password123!',
    });

    const res = await request(app).post('/api/auth/login').set(CSRF_HEADERS).send({
      email: '  AARAV@example.com ',
      password: 'Password123!',
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      role: 'user',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('tc_session=');
    expect(cookie).toContain('HttpOnly');
  });

  it('login: wrong password and unknown email give identical 401 body', async () => {
    const app = createApp({ db, clock, config });
    await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav',
      email: 'aarav@example.com',
      password: 'Password123!',
    });

    const wrongPwd = await request(app).post('/api/auth/login').set(CSRF_HEADERS).send({
      email: 'aarav@example.com',
      password: 'WrongPassword!',
    });
    const unknownEmail = await request(app).post('/api/auth/login').set(CSRF_HEADERS).send({
      email: 'nobody@example.com',
      password: 'WrongPassword!',
    });

    expect(wrongPwd.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPwd.body).toEqual({
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      },
    });
    expect(unknownEmail.body).toEqual(wrongPwd.body);
  });

  it('login: unknown email still performs a hash (timing guard: dummy verify is invoked)', async () => {
    const verifySpy = vi.spyOn(passwordModule, 'verifyPassword');
    const app = createApp({ db, clock, config });

    const res = await request(app).post('/api/auth/login').set(CSRF_HEADERS).send({
      email: 'nobody@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(401);
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(verifySpy).toHaveBeenCalledWith('Password123!', passwordModule.DUMMY_PASSWORD_HASH);
  });
});
