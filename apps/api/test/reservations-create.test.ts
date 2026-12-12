import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reservations } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/events/:id/reservations', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig({
    RESERVATION_TTL_SECONDS: '480',
    MAX_TICKETS_PER_RESERVATION: '10',
  });

  const baseEvent = {
    code: 'TC-RES-1',
    name: 'Monsoon Acoustic',
    venue: 'Tata Theatre',
    city: 'Mumbai',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 150_000,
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
    return res.body.id as string;
  }

  it('reserve: creates hold with expiresAt = now + TTL, price snapshot, serverNow; reduces seatsAvailable (BR-09)', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const customer = await createTestUser(app, db, { email: 'maya@example.com' });
    const eventId = await seedEvent(app, admin.token, { capacity: 15 });

    const anon = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set(CSRF_HEADERS)
      .send({ tickets: 2 });
    expect(anon.status).toBe(401);

    const res = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 3 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      eventId,
      tickets: 3,
      unitPricePaise: 150_000,
      totalPaise: 450_000,
      serverNow: '2026-10-18T12:00:00.000Z',
      expiresAt: '2026-10-18T12:08:00.000Z',
      status: 'active',
      bookingId: null,
    });

    const detail = await request(app).get(`/api/events/${eventId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.seatsAvailable).toBe(12);
  });

  it('reserve: expiresAt capped at event start (starts in 3 min -> expiresAt = startsAt)', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const customer = await createTestUser(app, db, { email: 'near@example.com' });
    const eventId = await seedEvent(app, admin.token, {
      startsAt: '2026-10-18T12:03:00.000Z',
    });

    const res = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 2 });

    expect(res.status).toBe(201);
    expect(res.body.expiresAt).toBe('2026-10-18T12:03:00.000Z');
  });

  it('BR-04/BR-05: validates integer >=1, availability wins over 10-ticket cap (D21), started rejects, seats unchanged', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const customer = await createTestUser(app, db, { email: 'rules@example.com' });
    const eventId = await seedEvent(app, admin.token, {
      capacity: 5,
      startsAt: '2026-10-18T14:00:00.000Z',
    });

    const invalid = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 0 });
    expect(invalid.status).toBe(400);

    // 12 > seatsAvailable(5) -> INSUFFICIENT_SEATS wins over TICKET_LIMIT_EXCEEDED
    const tooManyForAvail = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 12 });
    expect(tooManyForAvail.status).toBe(409);
    expect(tooManyForAvail.body.error.code).toBe('INSUFFICIENT_SEATS');
    expect(tooManyForAvail.body.error.details.available).toBe(5);

    const bigEventId = await seedEvent(app, admin.token, { code: 'TC-RES-BIG', capacity: 30 });
    const overCap = await request(app)
      .post(`/api/events/${bigEventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 11 });
    expect(overCap.status).toBe(409);
    expect(overCap.body.error.code).toBe('TICKET_LIMIT_EXCEEDED');
    expect(overCap.body.error.details.max).toBe(10);

    clock.setNow('2026-10-18T14:00:00.000Z');
    const started = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ tickets: 1 });
    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('EVENT_STARTED');
  });

  it('reserve: replaces caller live hold on same event and rolls back replacement on failure', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, { capacity: 10 });

    const first = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 4 });
    expect(first.status).toBe(201);

    const bobHold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ tickets: 3 });
    expect(bobHold.status).toBe(201);

    // Remaining seats for Alice: 10 - 3 (Bob) = 7. Replacing 4 -> 6 succeeds cleanly.
    const replaced = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 6 });
    expect(replaced.status).toBe(201);

    const [oldRow] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, first.body.id as string));
    expect(oldRow?.releasedAt).not.toBeNull();

    // Failed replacement (requesting 8 when only 7 free) rolls back -> old 6-ticket hold stays active!
    const failedReplace = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 8 });
    expect(failedReplace.status).toBe(409);
    expect(failedReplace.body.error.code).toBe('INSUFFICIENT_SEATS');

    const [activeRow] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, replaced.body.id as string));
    expect(activeRow?.releasedAt).toBeNull();

    const detail = await request(app).get(`/api/events/${eventId}`);
    expect(detail.body.seatsAvailable).toBe(1);
  });
});
