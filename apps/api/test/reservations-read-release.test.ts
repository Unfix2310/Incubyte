import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reservations } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { CSRF_HEADERS, makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET/DELETE /api/reservations/:id, expiry, /book supersede, and admin ticketsHeld', () => {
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

  async function seedEvent(app: ReturnType<typeof createApp>, adminToken: string, capacity = 10) {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'TC-HOLD-1',
        name: 'Hold Showcase',
        venue: 'Main Hall',
        city: 'Bengaluru',
        category: 'concert',
        startsAt: '2026-10-19T12:00:00.000Z',
        pricePaise: 100_000,
        capacity,
      });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it('get reservation: owner only; derived status active/expired/released/consumed; remaining via serverNow', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, 10);

    const created = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 2 });
    expect(created.status).toBe(201);
    const resId = created.body.id as string;

    const anon = await request(app).get(`/api/reservations/${resId}`);
    expect(anon.status).toBe(401);

    const other = await request(app)
      .get(`/api/reservations/${resId}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(other.status).toBe(404);

    const nonUuid = await request(app)
      .get('/api/reservations/not-a-uuid')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(nonUuid.status).toBe(404);

    clock.setNow('2026-10-18T12:03:00.000Z');
    const active = await request(app)
      .get(`/api/reservations/${resId}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(active.status).toBe(200);
    expect(active.body).toMatchObject({
      id: resId,
      status: 'active',
      serverNow: '2026-10-18T12:03:00.000Z',
      expiresAt: '2026-10-18T12:08:00.000Z',
      bookingId: null,
    });

    // Advance past expiresAt -> status derives as expired with no background job
    clock.setNow('2026-10-18T12:08:00.000Z');
    const expired = await request(app)
      .get(`/api/reservations/${resId}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(expired.status).toBe(200);
    expect(expired.body.status).toBe('expired');
  });

  it('release & abandoned hold: live->204 released, expired/released->204 no-op, other->404, consumed->409', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, 10);

    const r1 = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 4 });
    const r1Id = r1.body.id as string;

    const otherDel = await request(app)
      .delete(`/api/reservations/${r1Id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(otherDel.status).toBe(404);

    const del1 = await request(app)
      .delete(`/api/reservations/${r1Id}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(del1.status).toBe(204);

    // Idempotent no-op after released
    const delTwice = await request(app)
      .delete(`/api/reservations/${r1Id}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(delTwice.status).toBe(204);

    const evAfterRelease = await request(app).get(`/api/events/${eventId}`);
    expect(evAfterRelease.body.seatsAvailable).toBe(10);

    // Abandoned hold returns seats automatically after expiresAt
    const r2 = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 6 });
    clock.setNow('2026-10-18T12:09:00.000Z');
    const evAfterExpiry = await request(app).get(`/api/events/${eventId}`);
    expect(evAfterExpiry.body.seatsAvailable).toBe(10);
    const delExpired = await request(app)
      .delete(`/api/reservations/${r2.body.id as string}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(delExpired.status).toBe(204);

    // Consumed hold cannot be released -> 409
    const r3 = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 1 });
    await db
      .update(reservations)
      .set({ consumedAt: new Date('2026-10-18T12:10:00.000Z') })
      .where(eq(reservations.id, r3.body.id as string));

    const delConsumed = await request(app)
      .delete(`/api/reservations/${r3.body.id as string}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(delConsumed.status).toBe(409);
    expect(delConsumed.body.error.code).toBe('RESERVATION_CONSUMED');
  });

  it('/book supersedes caller live hold and admin stats + scope=all include ticketsHeld', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const alice = await createTestUser(app, db, { email: 'alice@example.com' });
    const bob = await createTestUser(app, db, { email: 'bob@example.com' });
    const eventId = await seedEvent(app, admin.token, 10);

    const aliceHold = await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 6 });
    expect(aliceHold.status).toBe(201);

    await request(app)
      .post(`/api/events/${eventId}/reservations`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ tickets: 2 });

    // Admin sees ticketsHeld = 8 across upcoming holds before /book supersedes Alice's 6
    const statsBefore = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(statsBefore.status).toBe(200);
    expect(statsBefore.body.ticketsHeld).toBe(8);
    expect(statsBefore.body.ticketsAvailable).toBe(2);

    const adminListBefore = await request(app)
      .get('/api/events?scope=all')
      .set('Authorization', `Bearer ${admin.token}`)
      .set(CSRF_HEADERS);
    expect(adminListBefore.body.items[0].ticketsHeld).toBe(8);
    expect(adminListBefore.body.items[0].seatsAvailable).toBe(2);

    // Alice can /book 8 seats (her 6 held seats are released inside the same lock!)
    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ tickets: 8 });
    expect(bookRes.status).toBe(201);

    const [superseded] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, aliceHold.body.id as string));
    expect(superseded?.releasedAt).not.toBeNull();

    const statsAfter = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(statsAfter.body.ticketsHeld).toBe(2);
    expect(statsAfter.body.ticketsAvailable).toBe(0);
  });
});
