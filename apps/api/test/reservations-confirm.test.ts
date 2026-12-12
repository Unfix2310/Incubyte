import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookings, events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/reservations/:id/confirm', () => {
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

  async function seedEvent(
    app: ReturnType<typeof createApp>,
    adminToken: string,
    override: Record<string, unknown> = {},
  ) {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'TC-CONF-1',
        name: 'Confirm Symphony',
        venue: 'Jamshed Bhabha Theatre',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-19T12:00:00.000Z',
        pricePaise: 200_000,
        capacity: 10,
        ...override,
      });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it('confirm & D5: creates booking at snapshot price (201), double-confirm returns 200 same booking; price edit does not change total', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const customer = await createTestUser(app, db, { email: 'conf@example.com' });
    const eventId = await seedEvent(app, admin.token, { pricePaise: 200_000 });

    const hold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 3 });
    expect(hold.status).toBe(201);
    const resId = hold.body.id as string;

    // D5: admin raises price from ₹2,000 -> ₹3,500 while hold is active
    const priceEdit = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-CONF-1',
        name: 'Confirm Symphony',
        venue: 'Jamshed Bhabha Theatre',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-19T12:00:00.000Z',
        pricePaise: 350_000,
        capacity: 10,
      });
    expect(priceEdit.status).toBe(200);

    const confirm1 = await request(app)
      .post(`/api/reservations/${resId}/confirm`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(confirm1.status).toBe(201);
    expect(confirm1.body.unitPricePaise).toBe(200_000);
    expect(confirm1.body.totalPaise).toBe(600_000);

    // Double confirm -> 200 returning same booking, still only 1 booking row
    const confirm2 = await request(app)
      .post(`/api/reservations/${resId}/confirm`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(confirm2.status).toBe(200);
    expect(confirm2.body.id).toBe(confirm1.body.id);

    const rows = await db.select().from(bookings).where(eq(bookings.reservationId, resId));
    expect(rows).toHaveLength(1);

    const getRes = await request(app)
      .get(`/api/reservations/${resId}`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(getRes.body.status).toBe('consumed');
    expect(getRes.body.bookingId).toBe(confirm1.body.id);
  });

  it('confirm: two parallel confirms yield one 201 and one 200 with a single booking row', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const customer = await createTestUser(app, db, { email: 'pconf@example.com' });
    const eventId = await seedEvent(app, admin.token);

    const hold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 2 });
    const resId = hold.body.id as string;

    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/reservations/${resId}/confirm`)
        .set('Authorization', `Bearer ${customer.token}`),
      request(app)
        .post(`/api/reservations/${resId}/confirm`)
        .set('Authorization', `Bearer ${customer.token}`),
    ]);

    expect([c1.status, c2.status].sort((a, b) => a - b)).toEqual([200, 201]);
    expect(c1.body.id).toBe(c2.body.id);

    const rows = await db.select().from(bookings).where(eq(bookings.reservationId, resId));
    expect(rows).toHaveLength(1);
  });

  it('confirm: rejects expired (strict expiresAt === now), released, replaced, started, other user, deleted event', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, { startsAt: '2026-10-18T15:00:00.000Z' });

    const rExp = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    const rExpId = rExp.body.id as string;

    // Wrong user -> 404
    const other = await request(app)
      .post(`/api/reservations/${rExpId}/confirm`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(other.status).toBe(404);

    // Non-UUID -> 404
    const badUuid = await request(app)
      .post('/api/reservations/not-uuid/confirm')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(badUuid.status).toBe(404);

    // Exact boundary expiresAt === now is expired (409 RESERVATION_EXPIRED)
    clock.setNow('2026-10-18T12:08:00.000Z');
    const atExpiry = await request(app)
      .post(`/api/reservations/${rExpId}/confirm`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(atExpiry.status).toBe(409);
    expect(atExpiry.body.error.code).toBe('RESERVATION_EXPIRED');

    // Released hold & replaced hold -> 409 RESERVATION_RELEASED
    const rRel = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    await request(app)
      .delete(`/api/reservations/${rRel.body.id as string}`)
      .set('Authorization', `Bearer ${alice.token}`);
    const confirmRel = await request(app)
      .post(`/api/reservations/${rRel.body.id as string}/confirm`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(confirmRel.status).toBe(409);
    expect(confirmRel.body.error.code).toBe('RESERVATION_RELEASED');

    const rOld = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    const rNew = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 2 });
    const confirmOld = await request(app)
      .post(`/api/reservations/${rOld.body.id as string}/confirm`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(confirmOld.status).toBe(409);
    expect(confirmOld.body.error.code).toBe('RESERVATION_RELEASED');

    // Release active rNew -> verify deleted event -> 404
    await db.delete(events).where(eq(events.id, eventId));
    const afterDelete = await request(app)
      .post(`/api/reservations/${rNew.body.id as string}/confirm`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set(CSRF_HEADERS);
    expect(afterDelete.status).toBe(404);
  });

  it('D4: confirm vs competing reserve at exact expiry boundary -> exactly one wins; EVENT_STARTED on started event', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, {
      capacity: 1,
      startsAt: '2026-10-18T12:15:00.000Z',
    });

    const hold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    const resId = hold.body.id as string;

    // Boundary: expiresAt === now -> confirm loses with RESERVATION_EXPIRED, bob's reserve wins 201!
    clock.setNow('2026-10-18T12:08:00.000Z');
    const [confRes, bobRes] = await Promise.all([
      request(app)
        .post(`/api/reservations/${resId}/confirm`)
        .set('Authorization', `Bearer ${alice.token}`),
      request(app)
        .post(`/api/events/${eventId}/reservations`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ tickets: 1 }),
    ]);

    expect(confRes.status).toBe(409);
    expect(confRes.body.error.code).toBe('RESERVATION_EXPIRED');
    expect(bobRes.status).toBe(201);

    // Admin moves startsAt earlier (12:10) while bob's hold is still active until 12:15 -> at 12:10 confirm gets EVENT_STARTED
    await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-CONF-1',
        name: 'Confirm Symphony',
        venue: 'Jamshed Bhabha Theatre',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-18T12:10:00.000Z',
        pricePaise: 200_000,
        capacity: 1,
      });

    clock.setNow('2026-10-18T12:10:00.000Z');
    const startedConf = await request(app)
      .post(`/api/reservations/${bobRes.body.id as string}/confirm`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(startedConf.status).toBe(409);
    expect(startedConf.body.error.code).toBe('EVENT_STARTED');
  });
});
