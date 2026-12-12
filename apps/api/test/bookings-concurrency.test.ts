import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('booking concurrency', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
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

  it('concurrency: 30 parallel books of 1 ticket for 10 seats → exactly 10 succeed, rest 409, seatsAvailable = 0', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'crowd@example.com' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-CONC-1',
        name: 'Limited Show',
        venue: 'Studio',
        city: 'Ahmedabad',
        category: 'comedy',
        startsAt: '2026-10-20T14:30:00.000Z',
        pricePaise: 50_000,
        capacity: 10,
      });
    const eventId = created.body.id as string;

    // Warm up pool before parallel barrier
    await db.execute(sql`SELECT 1`);

    const responses = await Promise.all(
      Array.from({ length: 30 }, () =>
        request(app)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${user.token}`)
          .send({ tickets: 1 }),
      ),
    );

    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);
    expect(successes).toHaveLength(10);
    expect(conflicts).toHaveLength(20);
    for (const c of conflicts) {
      expect(c.body.error.code).toBe('INSUFFICIENT_SEATS');
    }

    const eventRes = await request(app).get(`/api/events/${eventId}`);
    expect(eventRes.body.seatsAvailable).toBe(0);
  });

  it('concurrency: two parallel books of the last ticket → one 201, one 409', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const u1 = await createTestUser(app, db, { role: 'user', email: 'u1@example.com' });
    const u2 = await createTestUser(app, db, { role: 'user', email: 'u2@example.com' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-LAST-1',
        name: 'Last Seat',
        venue: 'Studio',
        city: 'Pune',
        category: 'theatre',
        startsAt: '2026-10-20T14:30:00.000Z',
        pricePaise: 75_000,
        capacity: 1,
      });
    const eventId = created.body.id as string;

    await db.execute(sql`SELECT 1`);

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${u1.token}`)
        .send({ tickets: 1 }),
      request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${u2.token}`)
        .send({ tickets: 1 }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const eventRes = await request(app).get(`/api/events/${eventId}`);
    expect(eventRes.body.seatsAvailable).toBe(0);
  });
});
