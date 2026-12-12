import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/events/:id/add-seats', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  const baseEvent = {
    code: 'TC-SEAT-1',
    name: 'Seat Test',
    venue: 'GMDC',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 50_000,
    capacity: 100,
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

  it('add-seats: requires admin (401/403) and returns 404 for unknown/non-UUID', async () => {
    const app = createApp({ db, clock, config });
    const anon = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000999/add-seats')
      .set('X-Requested-With', 'ticketcraft')
      .send({ seats: 10 });
    expect(anon.status).toBe(401);

    const user = await createTestUser(app, db, { role: 'user' });
    const forbidden = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000999/add-seats')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ seats: 10 });
    expect(forbidden.status).toBe(403);

    const admin = await createTestUser(app, db, { role: 'admin', email: 'admin@example.com' });
    const badId = await request(app)
      .post('/api/events/bad-id/add-seats')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats: 10 });
    expect(badId.status).toBe(404);

    const missing = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000999/add-seats')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats: 10 });
    expect(missing.status).toBe(404);
  });

  it('BR-10: add-seats increases capacity and seatsAvailable; rejects total > 100 000', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);
    const eventId = created.body.id as string;

    const added = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats: 50 });
    expect(added.status).toBe(200);
    expect(added.body.capacity).toBe(150);
    expect(added.body.seatsAvailable).toBe(150);

    const overflow = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats: 99_851 });
    expect(overflow.status).toBe(400);
    expect(overflow.body.error.code).toBe('VALIDATION_ERROR');
  });

  it.each([0, -1, 2.5, 100_001, '10'])('BR-10: rejects invalid seats %p', async (seats) => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);

    const res = await request(app)
      .post(`/api/events/${created.body.id as string}/add-seats`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('BR-03: add-seats on a started event → 409 EVENT_STARTED', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, startsAt: '2026-10-18T14:00:00.000Z' });

    clock.setNow('2026-10-18T14:00:00.000Z');
    const res = await request(app)
      .post(`/api/events/${created.body.id as string}/add-seats`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ seats: 25 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_STARTED');
  });
});
