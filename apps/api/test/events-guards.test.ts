import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('Events guards (BR-11, BR-10)', () => {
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

  async function seedEventWithBooking(opts: { cancelAfterBook?: boolean } = {}) {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const buyer = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-GRD-1',
        name: 'Guarded Concert',
        venue: 'Riverfront',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 150_000,
        capacity: 10,
      });

    const eventId = created.body.id as string;

    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ tickets: 4 });

    if (opts.cancelAfterBook) {
      await request(app)
        .post(`/api/bookings/${booked.body.id as string}/cancel`)
        .set('Authorization', `Bearer ${buyer.token}`);
    }

    return { app, admin, buyer, eventId, bookingId: booked.body.id as string };
  }

  it('BR-11: DELETE /api/events/:id with a confirmed booking rejects 409 EVENT_HAS_BOOKINGS', async () => {
    const { app, admin, eventId } = await seedEventWithBooking();

    const res = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_HAS_BOOKINGS');
  });

  it('BR-11: DELETE /api/events/:id with only cancelled bookings rejects 409 EVENT_HAS_BOOKINGS', async () => {
    const { app, admin, eventId } = await seedEventWithBooking({ cancelAfterBook: true });

    const res = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_HAS_BOOKINGS');
  });

  it('BR-11: DB foreign key ON DELETE RESTRICT rejects raw SQL delete when bookings exist', async () => {
    const { eventId } = await seedEventWithBooking();

    await expect(db.execute(sql`DELETE FROM events WHERE id = ${eventId}::uuid`)).rejects.toThrow();
  });

  it('BR-10: PUT /api/events/:id capacity below committed rejects 409 CAPACITY_BELOW_COMMITTED', async () => {
    const { app, admin, eventId } = await seedEventWithBooking();

    const res = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-GRD-1',
        name: 'Guarded Concert',
        venue: 'Riverfront',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 150_000,
        capacity: 3,
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CAPACITY_BELOW_COMMITTED');
    expect(res.body.error.details).toEqual({ committed: 4 });
  });

  it('BR-10 / BR-09: PUT /api/events/:id capacity equal to committed succeeds 200 and seatsAvailable tracks book/cancel', async () => {
    const { app, admin, buyer, eventId, bookingId } = await seedEventWithBooking();

    const afterBook = await request(app).get(`/api/events/${eventId}`);
    expect(afterBook.status).toBe(200);
    expect(afterBook.body.seatsAvailable).toBe(6);

    const updated = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-GRD-1',
        name: 'Guarded Concert',
        venue: 'Riverfront',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 150_000,
        capacity: 4,
      });

    expect(updated.status).toBe(200);
    expect(updated.body.capacity).toBe(4);
    expect(updated.body.seatsAvailable).toBe(0);

    await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${buyer.token}`);

    const afterCancel = await request(app).get(`/api/events/${eventId}`);
    expect(afterCancel.status).toBe(200);
    expect(afterCancel.body.seatsAvailable).toBe(4);
  });
});
