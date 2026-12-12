import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/events/:id', () => {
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

  it('get: returns event by id, including started events; non-UUID → 404; unknown → 404', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-GET-1',
        name: 'Acoustic Evening',
        venue: 'Tagore Hall',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: '2026-10-18T14:00:00.000Z',
        pricePaise: 99_900,
        capacity: 15,
      });
    expect(created.status).toBe(201);
    const eventId = created.body.id as string;

    // Public read (no auth) while upcoming
    const publicGet = await request(app).get(`/api/events/${eventId}`);
    expect(publicGet.status).toBe(200);
    expect(publicGet.body.id).toBe(eventId);
    expect(publicGet.body.code).toBe('TC-GET-1');

    // Advance clock past startsAt -> still 200, availability=started
    clock.setNow('2026-10-18T15:00:00.000Z');
    const startedGet = await request(app).get(`/api/events/${eventId}`);
    expect(startedGet.status).toBe(200);
    expect(startedGet.body.availability).toBe('started');
    expect(startedGet.body.bookable).toBe(false);

    // Non-UUID -> 404
    const nonUuid = await request(app).get('/api/events/not-a-uuid');
    expect(nonUuid.status).toBe(404);
    expect(nonUuid.body.error.code).toBe('NOT_FOUND');

    // Unknown UUID -> 404
    const unknown = await request(app).get('/api/events/00000000-0000-4000-8000-000000000999');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });

  it('get: availability and bookable fields follow BR-14 (injected clock)', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const fewLeft = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-FEW-1',
        name: 'Small Room',
        venue: 'Studio',
        city: 'Pune',
        category: 'comedy',
        startsAt: '2026-10-19T12:00:00.000Z',
        pricePaise: 49_900,
        capacity: 20,
      });

    const res = await request(app).get(`/api/events/${fewLeft.body.id as string}`);
    expect(res.status).toBe(200);
    expect(res.body.availability).toBe('few_left');
    expect(res.body.bookable).toBe(true);

    // Exactly at startsAt -> started
    clock.setNow('2026-10-19T12:00:00.000Z');
    const atStart = await request(app).get(`/api/events/${fewLeft.body.id as string}`);
    expect(atStart.status).toBe(200);
    expect(atStart.body.availability).toBe('started');
    expect(atStart.body.bookable).toBe(false);
  });
});
