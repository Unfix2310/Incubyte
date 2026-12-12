import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/bookings/:id/cancel', () => {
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

  async function setupEventAndBooking(
    app: ReturnType<typeof createApp>,
    opts: { startsAt?: string; capacity?: number; tickets?: number } = {},
  ) {
    const admin = await createTestUser(app, db, { role: 'admin' });
    const owner = await createTestUser(app, db, { role: 'user', email: 'owner@example.com' });

    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-CANC-1',
        name: 'Cancelable Show',
        venue: 'GMDC',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: opts.startsAt ?? '2026-10-20T14:00:00.000Z',
        pricePaise: 100_000,
        capacity: opts.capacity ?? 20,
      });

    const booked = await request(app)
      .post(`/api/events/${ev.body.id as string}/book`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ tickets: opts.tickets ?? 4 });

    return {
      eventId: ev.body.id as string,
      bookingId: booked.body.id as string,
      owner,
      admin,
    };
  }

  it('BR-08: owner cancels a confirmed booking before start → 200, cancelledAt set, seatsAvailable restored', async () => {
    const app = createApp({ db, clock, config });
    const { eventId, bookingId, owner } = await setupEventAndBooking(app);

    clock.setNow('2026-10-18T13:00:00.000Z');
    const res = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
    expect(res.body.displayStatus).toBe('cancelled');
    expect(res.body.cancelledAt).toBe('2026-10-18T13:00:00.000Z');
    expect(res.body.canCancel).toBe(false);

    const evAfter = await request(app).get(`/api/events/${eventId}`);
    expect(evAfter.body.seatsAvailable).toBe(20);
  });

  it('BR-08: other user → 404 and nothing changes', async () => {
    const app = createApp({ db, clock, config });
    const { eventId, bookingId } = await setupEventAndBooking(app);
    const other = await createTestUser(app, db, { role: 'user', email: 'other@example.com' });

    const res = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(res.status).toBe(404);

    const evAfter = await request(app).get(`/api/events/${eventId}`);
    expect(evAfter.body.seatsAvailable).toBe(16);
  });

  it('BR-08: already cancelled → 409 ALREADY_CANCELLED; seats not returned twice', async () => {
    const app = createApp({ db, clock, config });
    const { eventId, bookingId, owner } = await setupEventAndBooking(app);

    const first = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_CANCELLED');

    const evAfter = await request(app).get(`/api/events/${eventId}`);
    expect(evAfter.body.seatsAvailable).toBe(20);
  });

  it('BR-08: started event → 409 CANCEL_WINDOW_CLOSED; boundary startsAt === now rejected', async () => {
    const app = createApp({ db, clock, config });
    const { eventId, bookingId, owner } = await setupEventAndBooking(app, {
      startsAt: '2026-10-18T14:00:00.000Z',
    });

    clock.setNow('2026-10-18T14:00:00.000Z');
    const atStart = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(atStart.status).toBe(409);
    expect(atStart.body.error.code).toBe('CANCEL_WINDOW_CLOSED');

    clock.setNow('2026-10-18T15:00:00.000Z');
    const past = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(past.status).toBe(409);
    expect(past.body.error.code).toBe('CANCEL_WINDOW_CLOSED');

    const evAfter = await request(app).get(`/api/events/${eventId}`);
    expect(evAfter.body.seatsAvailable).toBe(16);
  });

  it('BR-08: two parallel cancels → one 200, one 409; seats returned once', async () => {
    const app = createApp({ db, clock, config });
    const { eventId, bookingId, owner } = await setupEventAndBooking(app);

    await db.execute(sql`SELECT 1`);

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${owner.token}`),
      request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${owner.token}`),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 409]);

    const evAfter = await request(app).get(`/api/events/${eventId}`);
    expect(evAfter.body.seatsAvailable).toBe(20);
  });
});
