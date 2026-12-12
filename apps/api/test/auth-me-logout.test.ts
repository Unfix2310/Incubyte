import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { users } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/auth/me and POST /api/auth/logout', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock();
  const config = makeTestConfig();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
    clock.setNow('2026-10-18T12:00:00.000Z');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('me: returns user for cookie; for Bearer; 401 for none/garbage/expired token', async () => {
    const app = createApp({ db, clock, config });
    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Aarav',
      email: 'aarav@example.com',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const cookie = reg.headers['set-cookie']?.[0] ?? '';

    const viaCookie = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(viaCookie.status).toBe(200);
    expect(viaCookie.body.user.email).toBe('aarav@example.com');

    const viaBearer = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(viaBearer.status).toBe(200);
    expect(viaBearer.body.user.id).toBe(reg.body.user.id);

    const anon = await request(app).get('/api/auth/me');
    expect(anon.status).toBe(401);

    const garbage = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt');
    expect(garbage.status).toBe(401);

    clock.setNow('2026-10-19T13:00:00.000Z');
    const expired = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(expired.status).toBe(401);

    // D10: invalid or non-Bearer Authorization header never falls back to a valid cookie
    clock.setNow('2026-10-18T12:00:00.000Z');
    const nonBearerWithCookie = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie)
      .set('Authorization', 'Basic abc123');
    expect(nonBearerWithCookie.status).toBe(401);

    const emptyBearerWithCookie = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie)
      .set('Authorization', 'Bearer ');
    expect(emptyBearerWithCookie.status).toBe(401);

    // Deleting the user invalidates even an unexpired JWT on the next request
    await db.delete(users).where(eq(users.id, reg.body.user.id as string));
    const afterDelete = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterDelete.status).toBe(401);
  });

  it('me: role change in DB applies to the next request (role not cached in token)', async () => {
    const app = createApp({ db, clock, config });
    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Promoted',
      email: 'promo@example.com',
      password: 'Password123!',
    });
    const token = reg.body.token as string;

    await db
      .update(users)
      .set({ role: 'admin' })
      .where(eq(users.id, reg.body.user.id as string));

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('admin');
  });

  it('auth: invalid Authorization header + valid session cookie → 401, nothing changes', async () => {
    const app = createApp({ db, clock, config });
    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Cookie User',
      email: 'cookie@example.com',
      password: 'Password123!',
    });
    const cookie = reg.headers['set-cookie']?.[0] ?? '';

    const badLogout = await request(app)
      .post('/api/auth/logout')
      .set(CSRF_HEADERS)
      .set('Cookie', cookie)
      .set('Authorization', 'Bearer bad-token');
    expect(badLogout.status).toBe(401);
    expect(badLogout.headers['set-cookie']).toBeUndefined();

    const stillWorks = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(stillWorks.status).toBe(200);
  });

  it('logout: clears cookie', async () => {
    const app = createApp({ db, clock, config });
    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Bye User',
      email: 'bye@example.com',
      password: 'Password123!',
    });
    const cookie = reg.headers['set-cookie']?.[0] ?? '';

    const res = await request(app).post('/api/auth/logout').set(CSRF_HEADERS).set('Cookie', cookie);
    expect(res.status).toBe(204);
    const cleared = res.headers['set-cookie']?.[0] ?? '';
    expect(cleared).toContain('tc_session=;');
  });

  it('auth: invalid, expired, or non-Bearer Authorization on public routes → 401 without cookie fallback', async () => {
    const app = createApp({ db, clock, config });
    const reg = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
      name: 'Public Probe',
      email: 'probe@example.com',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const cookie = reg.headers['set-cookie']?.[0] ?? '';

    const badBearerPublicGet = await request(app)
      .get('/api/events')
      .set('Cookie', cookie)
      .set('Authorization', 'Bearer bad-token');
    expect(badBearerPublicGet.status).toBe(401);
    expect(badBearerPublicGet.body.error.code).toBe('UNAUTHENTICATED');

    const nonBearerPublicGet = await request(app)
      .get('/api/events')
      .set('Cookie', cookie)
      .set('Authorization', 'Basic abc123');
    expect(nonBearerPublicGet.status).toBe(401);

    clock.setNow('2026-10-19T13:00:00.000Z');
    const expiredBearerPublicGet = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${token}`);
    expect(expiredBearerPublicGet.status).toBe(401);

    const badBearerPublicPost = await request(app)
      .post('/api/auth/login')
      .set(CSRF_HEADERS)
      .set('Authorization', 'Bearer bad-token')
      .send({ email: 'probe@example.com', password: 'Password123!' });
    expect(badBearerPublicPost.status).toBe(401);
  });
});
