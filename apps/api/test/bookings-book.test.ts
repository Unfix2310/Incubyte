import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/events/:id/book', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  const baseEvent = {
    code: 'TC-BOOK-1',
    name: 'Concert Night',
    venue: 'GMDC Ground',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 149_900,
    capacity: 25,
  };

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

  async function seedEvent(
    app: ReturnType<typeof createApp>,
    adminToken: string,
    override: Record<string, unknown> = {},
  ) {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...baseEvent, ...override });
    expect(res.status).toBe(201);
    return res.body as { id: string; pricePaise: number; capacity: number };
  }

  it('book: unauthenticated → 401; unknown event → 404; non-UUID → 404', async () => {
    const app = createApp({ db, clock, config });
    const anon = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000999/book')
      .set('X-Requested-With', 'ticketcraft')
      .send({ tickets: 1 });
    expect(anon.status).toBe(401);

    const user = await createTestUser(app, db, { role: 'user' });
    const badId = await request(app)
      .post('/api/events/not-a-uuid/book')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(badId.status).toBe(404);

    const missing = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000999/book')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(missing.status).toBe(404);
  });

  it('book: creates confirmed booking with reference, unit price, total, bookedAt; seatsAvailable decreases by tickets', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token);

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 4 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'confirmed',
      displayStatus: 'upcoming',
      tickets: 4,
      unitPricePaise: 149_900,
      totalPaise: 599_600,
      bookedAt: '2026-10-18T12:00:00.000Z',
      cancelledAt: null,
      canCancel: true,
      event: {
        id: event.id,
        code: 'TC-BOOK-1',
        name: 'Concert Night',
      },
    });
    expect(res.body.reference).toMatch(/^TC-BK-[A-Z2-7]{6}$/);

    const after = await request(app).get(`/api/events/${event.id}`);
    expect(after.body.seatsAvailable).toBe(21);
  });

  it.each([0, -1, 2.5, '2', null])('BR-04: rejects %p; seats unchanged', async (badTickets) => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, { capacity: 10 });

    const before = await request(app).get(`/api/events/${event.id}`);
    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: badTickets });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const after = await request(app).get(`/api/events/${event.id}`);
    expect(after.body.seatsAvailable).toBe(before.body.seatsAvailable);
  });

  it('BR-04: tickets > available → 409 INSUFFICIENT_SEATS with details.available; seats unchanged', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, { capacity: 5 });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 6 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_SEATS');
    expect(res.body.error.details).toEqual({ available: 5 });

    const after = await request(app).get(`/api/events/${event.id}`);
    expect(after.body.seatsAvailable).toBe(5);
  });

  it('BR-04: /book accepts more than 10 tickets when seats are available', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, { capacity: 50 });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 15 });

    expect(res.status).toBe(201);
    expect(res.body.tickets).toBe(15);
  });

  it('BR-06: a total above 2^31 paise is stored exactly', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, {
      pricePaise: 10_000_000,
      capacity: 300,
    });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 250 });

    expect(res.status).toBe(201);
    expect(res.body.totalPaise).toBe(2_500_000_000);
  });

  it('BR-05: started event and boundary startsAt === now → 409 EVENT_STARTED; seats unchanged', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, {
      startsAt: '2026-10-18T14:00:00.000Z',
      capacity: 10,
    });

    clock.setNow('2026-10-18T14:00:00.000Z');
    const atStart = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(atStart.status).toBe(409);
    expect(atStart.body.error.code).toBe('EVENT_STARTED');

    clock.setNow('2026-10-18T15:00:00.000Z');
    const past = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(past.status).toBe(409);
    expect(past.body.error.code).toBe('EVENT_STARTED');

    const after = await request(app).get(`/api/events/${event.id}`);
    expect(after.body.seatsAvailable).toBe(10);
  });

  it('BR-06: later price change does not alter existing booking totals', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, { pricePaise: 100_000, capacity: 20 });

    const booking = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 2 });
    expect(booking.status).toBe(201);
    expect(booking.body.totalPaise).toBe(200_000);

    const updated = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, pricePaise: 250_000, capacity: 20 });
    expect(updated.status).toBe(200);

    const rows = await pool.query<{ total_paise: string; unit_price_paise: number }>(
      'SELECT total_paise, unit_price_paise FROM bookings WHERE id = $1',
      [booking.body.id],
    );
    expect(rows.rows[0]?.unit_price_paise).toBe(100_000);
    expect(Number(rows.rows[0]?.total_paise)).toBe(200_000);
  });

  it('reference: unique, matches /^TC-BK-[A-Z2-7]{6}$/; collision retries (generator seam)', async () => {
    const refs = ['TC-BK-AAAAAA', 'TC-BK-AAAAAA', 'TC-BK-BBBBBB'];
    let idx = 0;
    const app = createApp({
      db,
      clock,
      config,
      generateBookingRef: () => refs[idx++] ?? 'TC-BK-CCCCCC',
    });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });
    const event = await seedEvent(app, admin.token, { capacity: 10 });

    const first = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(first.status).toBe(201);
    expect(first.body.reference).toBe('TC-BK-AAAAAA');

    const second = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 1 });
    expect(second.status).toBe(201);
    expect(second.body.reference).toBe('TC-BK-BBBBBB');
  });
});
