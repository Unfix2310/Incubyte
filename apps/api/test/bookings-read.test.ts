import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookings } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/bookings/me and GET /api/bookings/:id', () => {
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

  async function createEventHelper(
    app: ReturnType<typeof createApp>,
    adminToken: string,
    code: string,
    startsAt: string,
  ) {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Event ${code}`,
        venue: 'GMDC',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt,
        pricePaise: 50_000,
        capacity: 50,
      });
    return res.body.id as string;
  }

  it('BR-07: returns only the caller bookings with view filtering, ordering, counts and pagination', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const u1 = await createTestUser(app, db, { role: 'user', email: 'u1@example.com' });
    const u2 = await createTestUser(app, db, { role: 'user', email: 'u2@example.com' });

    const ePast = await createEventHelper(
      app,
      admin.token,
      'TC-PAST-1',
      '2026-10-18T14:00:00.000Z',
    );
    const eSoon = await createEventHelper(
      app,
      admin.token,
      'TC-SOON-1',
      '2026-10-19T14:00:00.000Z',
    );
    const eLater = await createEventHelper(
      app,
      admin.token,
      'TC-LATER-1',
      '2026-10-21T14:00:00.000Z',
    );
    const eCancelled = await createEventHelper(
      app,
      admin.token,
      'TC-CANC-1',
      '2026-10-22T14:00:00.000Z',
    );

    await request(app)
      .post(`/api/events/${ePast}/book`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ tickets: 1 });
    await request(app)
      .post(`/api/events/${eLater}/book`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ tickets: 2 });
    await request(app)
      .post(`/api/events/${eSoon}/book`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ tickets: 1 });
    const bCancelled = await request(app)
      .post(`/api/events/${eCancelled}/book`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ tickets: 1 });

    // Other user booking should never appear in u1's list
    await request(app)
      .post(`/api/events/${eSoon}/book`)
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ tickets: 3 });

    // Mark bCancelled as cancelled in DB directly (cancel endpoint comes in next cycle)
    await db
      .update(bookings)
      .set({ status: 'cancelled', cancelledAt: new Date('2026-10-18T13:00:00.000Z') })
      .where(eq(bookings.id, bCancelled.body.id as string));

    // Advance clock past ePast (14:00) -> 15:00
    clock.setNow('2026-10-18T15:00:00.000Z');

    const upcoming = await request(app)
      .get('/api/bookings/me?view=upcoming&page=1&pageSize=1')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(upcoming.status).toBe(200);
    expect(upcoming.body.counts).toEqual({ upcoming: 2, past: 1, cancelled: 1 });
    expect(upcoming.body.total).toBe(2);
    expect(upcoming.body.items).toHaveLength(1);
    expect(upcoming.body.items[0].event.code).toBe('TC-SOON-1');
    expect(upcoming.body.items[0].displayStatus).toBe('upcoming');
    expect(upcoming.body.items[0].canCancel).toBe(true);

    const upcomingPage2 = await request(app)
      .get('/api/bookings/me?view=upcoming&page=2&pageSize=1')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(upcomingPage2.body.items[0].event.code).toBe('TC-LATER-1');

    const past = await request(app)
      .get('/api/bookings/me?view=past')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(past.status).toBe(200);
    expect(past.body.items).toHaveLength(1);
    expect(past.body.items[0].event.code).toBe('TC-PAST-1');
    expect(past.body.items[0].displayStatus).toBe('completed');
    expect(past.body.items[0].canCancel).toBe(false);

    const cancelled = await request(app)
      .get('/api/bookings/me?view=cancelled')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.items).toHaveLength(1);
    expect(cancelled.body.items[0].displayStatus).toBe('cancelled');
    expect(cancelled.body.items[0].canCancel).toBe(false);
  });

  it('get /bookings/:id: owner 200; other user 404; unknown 404; unauthenticated 401', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const owner = await createTestUser(app, db, { role: 'user', email: 'owner@example.com' });
    const other = await createTestUser(app, db, { role: 'user', email: 'other@example.com' });

    const eventId = await createEventHelper(
      app,
      admin.token,
      'TC-ID-1',
      '2026-10-20T14:00:00.000Z',
    );
    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ tickets: 2 });
    const bookingId = booked.body.id as string;

    const anon = await request(app).get(`/api/bookings/${bookingId}`);
    expect(anon.status).toBe(401);

    const ownRes = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownRes.status).toBe(200);
    expect(ownRes.body.id).toBe(bookingId);

    const otherRes = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(otherRes.status).toBe(404);

    const unknownRes = await request(app)
      .get('/api/bookings/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(unknownRes.status).toBe(404);

    const badId = await request(app)
      .get('/api/bookings/not-a-uuid')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badId.status).toBe(404);
  });
});
