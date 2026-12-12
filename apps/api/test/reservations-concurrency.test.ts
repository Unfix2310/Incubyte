import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('Reservation concurrency invariants', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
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

  it('concurrency: 30 parallel reserves of 1 for 10 seats -> exactly 10 holds, seatsAvailable = 0', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-RCON-1',
        name: 'Parallel Reserve Gala',
        venue: 'Main Arena',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-20T12:00:00.000Z',
        pricePaise: 50_000,
        capacity: 10,
      });
    const eventId = created.body.id as string;

    const usersList = await Promise.all(
      Array.from({ length: 30 }, (_, idx) =>
        createTestUser(app, db, { email: `res-user-${idx}@example.com` }),
      ),
    );

    // Barrier: warm connection + fire all 30 parallel requests simultaneously
    const responses = await Promise.all(
      usersList.map((u) =>
        request(app)
          .post(`/api/events/${eventId}/reservations`)
          .set('Authorization', `Bearer ${u.token}`)
          .send({ tickets: 1 }),
      ),
    );

    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);
    expect(successes).toHaveLength(10);
    expect(conflicts).toHaveLength(20);

    const detail = await request(app).get(`/api/events/${eventId}`);
    expect(detail.body.seatsAvailable).toBe(0);
  });

  it('concurrency: last ticket reserved by two users -> one 201, one 409', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const userA = await createTestUser(app, db, { email: 'race-a@example.com' });
    const userB = await createTestUser(app, db, { email: 'race-b@example.com' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-RCON-2',
        name: 'Final Seat Race',
        venue: 'Club Room',
        city: 'Pune',
        category: 'comedy',
        startsAt: '2026-10-20T12:00:00.000Z',
        pricePaise: 40_000,
        capacity: 1,
      });
    const eventId = created.body.id as string;

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/events/${eventId}/reservations`)
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${eventId}/reservations`)
        .set('Authorization', `Bearer ${userB.token}`)
        .send({ tickets: 1 }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const detail = await request(app).get(`/api/events/${eventId}`);
    expect(detail.body.seatsAvailable).toBe(0);
  });
});
