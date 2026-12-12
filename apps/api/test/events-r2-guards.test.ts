import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, reservations } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('Events R2 guards (BR-10, BR-11)', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig({ RESERVATION_TTL_SECONDS: '480' });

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

  async function seedEvent(app: ReturnType<typeof createApp>, adminToken: string, capacity = 20) {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'TC-R2GRD-1',
        name: 'Guarded R2 Event',
        venue: 'Main Arena',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 100_000,
        capacity,
      });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it('BR-10: PUT capacity cannot go below sold + live holds (409 CAPACITY_BELOW_COMMITTED)', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const buyer = await createTestUser(app, db, { email: 'buyer@example.com' });
    const holder = await createTestUser(app, db, { email: 'holder@example.com' });
    const eventId = await seedEvent(app, admin.token, 20);

    await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ tickets: 5 });

    await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${holder.token}`)
      .send({ tickets: 4 });

    // Committed = 5 sold + 4 held = 9; capacity=8 rejected, capacity=9 succeeds
    const tooLow = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-R2GRD-1',
        name: 'Guarded R2 Event',
        venue: 'Main Arena',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 100_000,
        capacity: 8,
      });

    expect(tooLow.status).toBe(409);
    expect(tooLow.body.error.code).toBe('CAPACITY_BELOW_COMMITTED');
    expect(tooLow.body.error.details.committed).toBe(9);

    const exactOk = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-R2GRD-1',
        name: 'Guarded R2 Event',
        venue: 'Main Arena',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 100_000,
        capacity: 9,
      });
    expect(exactOk.status).toBe(200);
    expect(exactOk.body.seatsAvailable).toBe(0);
  });

  it('BR-11: DELETE with live reservation rejects 409 EVENT_HAS_ACTIVE_RESERVATIONS with retryAfterSeconds; cascades after expiry', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const holder = await createTestUser(app, db, { email: 'holder@example.com' });
    const eventId = await seedEvent(app, admin.token, 10);

    const hold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${holder.token}`)
      .send({ tickets: 2 });
    const resId = hold.body.id as string;

    clock.setNow('2026-10-18T12:03:00.000Z');
    const delBlocked = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(delBlocked.status).toBe(409);
    expect(delBlocked.body.error.code).toBe('EVENT_HAS_ACTIVE_RESERVATIONS');
    expect(delBlocked.body.error.details.retryAfterSeconds).toBe(300);

    // Advance to exact expiry -> delete succeeds cleanly and cascades stale reservation row
    clock.setNow('2026-10-18T12:08:00.000Z');
    const delOk = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(delOk.status).toBe(204);

    const remainingRes = await db.select().from(reservations).where(eq(reservations.id, resId));
    expect(remainingRes).toHaveLength(0);
  });

  it('BR-11 concurrency: concurrent reserve vs delete never leaves an orphan reservation', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const holder = await createTestUser(app, db, { email: 'holder@example.com' });
    const eventId = await seedEvent(app, admin.token, 10);

    const [reserveRes, deleteRes] = await Promise.all([
      request(app)
        .post(`/api/events/${eventId}/reservations`)
        .set('Authorization', `Bearer ${holder.token}`)
        .send({ tickets: 2 }),
      request(app).delete(`/api/events/${eventId}`).set('Authorization', `Bearer ${admin.token}`),
    ]);

    // Either reserve won (201) -> delete rejected (409), OR delete won (204) -> reserve got 404
    const eventRows = await db.select().from(events).where(eq(events.id, eventId));
    const resRows = await db.select().from(reservations).where(eq(reservations.eventId, eventId));

    if (deleteRes.status === 204) {
      expect(reserveRes.status).toBe(404);
      expect(eventRows).toHaveLength(0);
      expect(resRows).toHaveLength(0);
    } else {
      expect(reserveRes.status).toBe(201);
      expect(deleteRes.status).toBe(409);
      expect(eventRows).toHaveLength(1);
      expect(resRows).toHaveLength(1);
    }
  });
});
