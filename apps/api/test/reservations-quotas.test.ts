import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('Reservation quotas (D11)', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig({
    RESERVATION_TTL_SECONDS: '480',
    MAX_LIVE_HOLDS_PER_USER: '3',
    RESERVATION_CREATES_PER_10_MIN: '10',
  });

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

  async function seedEvents(app: ReturnType<typeof createApp>, adminToken: string, count: number) {
    const ids: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: `TC-QTA-${i + 1}`,
          name: `Quota Event ${i + 1}`,
          venue: 'Studio',
          city: 'Bengaluru',
          category: 'concert',
          startsAt: '2026-10-20T12:00:00.000Z',
          pricePaise: 100_000,
          capacity: 50,
        });
      expect(res.status).toBe(201);
      ids.push(res.body.id as string);
    }
    return ids;
  }

  it('D11: 4th concurrent live hold -> 429 Retry-After oldest hold; replacing works at 3 holds; other user & admin unaffected', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventIds = await seedEvents(app, admin.token, 5);

    // Hold 1 at 12:00 (expires 12:08), Hold 2 at 12:01 (12:09), Hold 3 at 12:02 (12:10)
    await request(app)
      .post(`/api/events/${eventIds[0]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    clock.setNow('2026-10-18T12:01:00.000Z');
    await request(app)
      .post(`/api/events/${eventIds[1]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    clock.setNow('2026-10-18T12:02:00.000Z');
    await request(app)
      .post(`/api/events/${eventIds[2]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });

    // Replacing Hold 1 on same event succeeds even at 3 live holds
    const replaceRes = await request(app)
      .post(`/api/events/${eventIds[0]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 2 });
    expect(replaceRes.status).toBe(201);

    // 4th distinct event -> 429 RATE_LIMITED with Retry-After = oldest remaining hold (Hold 2 at 12:09 = 420s from 12:02)
    const fourth = await request(app)
      .post(`/api/events/${eventIds[3]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe('RATE_LIMITED');
    expect(Number(fourth.headers['retry-after'])).toBe(420);
    expect(fourth.body.error.details.retryAfterSeconds).toBe(420);

    // Other user unaffected
    const bobRes = await request(app)
      .post(`/api/events/${eventIds[3]}/reservations`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ tickets: 1 });
    expect(bobRes.status).toBe(201);

    // Admin exempt from hold limits across 4+ events
    for (const evId of eventIds) {
      const admRes = await request(app)
        .post(`/api/events/${evId}/reservations`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ tickets: 1 });
      expect(admRes.status).toBe(201);
    }

    // Survives app restart (new createApp instance counts from PostgreSQL table)
    const restartedApp = createApp({ db, clock, config });
    const afterRestart = await request(restartedApp)
      .post(`/api/events/${eventIds[4]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    expect(afterRestart.status).toBe(429);
  });

  it('D11: 11th creation in rolling 10 min -> 429 even if released; window slides; replacement counts toward creations', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const [eventId] = await seedEvents(app, admin.token, 1);

    // 10 creations on the same event (each replaces the prior hold) -> 10 succeed
    for (let i = 0; i < 10; i += 1) {
      clock.setNow(new Date(Date.parse('2026-10-18T12:00:00.000Z') + i * 1000));
      const res = await request(app)
        .post(`/api/events/${eventId}/reservations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ tickets: 1 });
      expect(res.status).toBe(201);
      // Release latest cleanly too — released/expired creations still count in 10-min rolling window
      if (i === 9) {
        await request(app)
          .delete(`/api/reservations/${res.body.id as string}`)
          .set('Authorization', `Bearer ${alice.token}`);
      }
    }

    // 11th creation at 12:01:00 -> 429 (oldest creation at 12:00:00 expires from window at 12:10:00 -> 540s)
    clock.setNow('2026-10-18T12:01:00.000Z');
    const eleventh = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('RATE_LIMITED');
    expect(Number(eleventh.headers['retry-after'])).toBe(540);

    // Window slides past 12:10:00 -> 12:10:01 succeeds!
    clock.setNow('2026-10-18T12:10:01.000Z');
    const afterWindow = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    expect(afterWindow.status).toBe(201);
  });

  it('D11 concurrency: parallel live-hold/creation quotas and parallel book+reserve never deadlock', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventIds = await seedEvents(app, admin.token, 6);

    // Alice has 2 live holds; 2 parallel reserves on different events -> exactly one 201 and one 429
    await request(app)
      .post(`/api/events/${eventIds[0]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    await request(app)
      .post(`/api/events/${eventIds[1]}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });

    const [p1, p2] = await Promise.all([
      request(app)
        .post(`/api/events/${eventIds[2]}/reservations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${eventIds[3]}/reservations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ tickets: 1 }),
    ]);
    expect([p1.status, p2.status].sort((a, b) => a - b)).toEqual([201, 429]);

    // Bob has 9 creations; 2 parallel reserves on different events -> exactly one 201 and one 429
    for (let i = 0; i < 9; i += 1) {
      await request(app)
        .post(`/api/events/${eventIds[0]}/reservations`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ tickets: 1 });
    }
    const [b1, b2] = await Promise.all([
      request(app)
        .post(`/api/events/${eventIds[4]}/reservations`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${eventIds[5]}/reservations`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ tickets: 1 }),
    ]);
    expect([b1.status, b2.status].sort((a, b) => a - b)).toEqual([201, 429]);

    // Parallel direct /book and /reserve by same user on same event do not deadlock (NO KEY UPDATE)
    const [bookRes, holdRes] = await Promise.all([
      request(app)
        .post(`/api/events/${eventIds[0]}/book`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${eventIds[0]}/reservations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ tickets: 1 }),
    ]);
    expect(bookRes.status).toBeLessThan(500);
    expect(holdRes.status).toBeLessThan(500);
  });
});
