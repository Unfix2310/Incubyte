import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/admin/stats', () => {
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

  it('rejects unauthenticated requests with 401 UNAUTHENTICATED', async () => {
    const app = createApp({ db, clock, config });
    const res = await request(app).get('/api/admin/stats');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects non-admin users with 403 FORBIDDEN', async () => {
    const app = createApp({ db, clock, config });
    const user = await createTestUser(app, db, { role: 'user' });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${user.token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns zero totals when database has no events or bookings', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      totalEvents: 0,
      upcomingEvents: 0,
      confirmedBookings: 0,
      ticketsAvailable: 0,
      ticketsHeld: 0,
    });
  });

  it('stats: totals match fixtures across upcoming, past, confirmed, and cancelled records', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const buyer = await createTestUser(app, db, { role: 'user', email: 'buyer@example.com' });

    // Create two upcoming events
    const ev1 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-ST-1',
        name: 'Upcoming One',
        venue: 'Hall A',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-20T14:00:00.000Z',
        pricePaise: 100_000,
        capacity: 50,
      });
    const ev2 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-ST-2',
        name: 'Upcoming Two',
        venue: 'Hall B',
        city: 'Pune',
        category: 'comedy',
        startsAt: '2026-10-21T14:00:00.000Z',
        pricePaise: 50_000,
        capacity: 20,
      });

    // Book 4 tickets on ev1 (confirmed) and 3 tickets on ev2 (then cancel)
    await request(app)
      .post(`/api/events/${ev1.body.id as string}/book`)
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ tickets: 4 });
    const toCancel = await request(app)
      .post(`/api/events/${ev2.body.id as string}/book`)
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ tickets: 3 });
    await request(app)
      .post(`/api/bookings/${toCancel.body.id as string}/cancel`)
      .set('Authorization', `Bearer ${buyer.token}`);

    // Insert a past event directly (capacity 100 must NOT count toward ticketsAvailable or upcomingEvents)
    await db.insert(events).values({
      code: 'TC-ST-PAST',
      name: 'Past Event',
      description: '',
      venue: 'Old Hall',
      city: 'Delhi',
      category: 'theatre',
      startsAt: new Date('2026-10-10T14:00:00.000Z'),
      pricePaise: 80_000,
      capacity: 100,
      isFeatured: false,
    });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(200);
    // Upcoming: ev1 (50 - 4 = 46), ev2 (20 - 0 = 20) => 66 available
    expect(res.body).toEqual({
      totalEvents: 3,
      upcomingEvents: 2,
      confirmedBookings: 1,
      ticketsAvailable: 66,
      ticketsHeld: 0,
    });
  });
});
