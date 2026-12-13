import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('PUT /api/events/:id', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  const baseEvent = {
    code: 'TC-UPD-1',
    name: 'Original Name',
    description: 'Desc',
    venue: 'GMDC Ground',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 100_000,
    capacity: 100,
    isFeatured: false,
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

  it('update: requires admin (401/403) and returns 404 for unknown/non-UUID', async () => {
    const app = createApp({ db, clock, config });
    const anon = await request(app)
      .put('/api/events/00000000-0000-4000-8000-000000000999')
      .set('X-Requested-With', 'ticketcraft')
      .send(baseEvent);
    expect(anon.status).toBe(401);

    const user = await createTestUser(app, db, { role: 'user' });
    const forbidden = await request(app)
      .put('/api/events/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${user.token}`)
      .send(baseEvent);
    expect(forbidden.status).toBe(403);

    const admin = await createTestUser(app, db, { role: 'admin', email: 'admin@example.com' });
    const badId = await request(app)
      .put('/api/events/not-a-uuid')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);
    expect(badId.status).toBe(404);

    const missing = await request(app)
      .put('/api/events/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);
    expect(missing.status).toBe(404);
  });

  it('BR-01: update to another event code → 409; own code unchanged → 200', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const e1 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-ONE-1' });
    const e2 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-TWO-2' });

    const dup = await request(app)
      .put(`/api/events/${e2.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'tc-one-1' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EVENT_CODE_TAKEN');

    const own = await request(app)
      .put(`/api/events/${e1.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'tc-one-1', name: 'Updated Name' });
    expect(own.status).toBe(200);
    expect(own.body.name).toBe('Updated Name');
    expect(own.body.code).toBe('TC-ONE-1');
  });

  it('BR-03: update on a started event → 409 EVENT_STARTED', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, startsAt: '2026-10-18T14:00:00.000Z' });

    clock.setNow('2026-10-18T14:00:00.000Z');
    const res = await request(app)
      .put(`/api/events/${created.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, startsAt: '2026-10-20T14:00:00.000Z' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_STARTED');
  });

  it('BR-02: update validates like create', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);

    const invalid = await request(app)
      .put(`/api/events/${created.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, pricePaise: 0 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('BR-12: update isFeatured moves the flag', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const e1 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-F1', isFeatured: true });
    const e2 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-F2', isFeatured: false });

    const res = await request(app)
      .put(`/api/events/${e2.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-F2', isFeatured: true });
    expect(res.status).toBe(200);
    expect(res.body.isFeatured).toBe(true);

    const [firstRow] = await db
      .select()
      .from(events)
      .where(eq(events.id, e1.body.id as string));
    expect(firstRow?.isFeatured).toBe(false);
  });

  it('BR-02: update accepts local /images/events/*.webp path and rejects unsafe paths', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(baseEvent);
    expect(created.status).toBe(201);

    const updated = await request(app)
      .put(`/api/events/${created.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, imageUrl: '/images/events/monsoon-acoustic-gala.webp' });
    expect(updated.status).toBe(200);
    expect(updated.body.imageUrl).toBe('/images/events/monsoon-acoustic-gala.webp');

    const bad = await request(app)
      .put(`/api/events/${created.body.id as string}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, imageUrl: '//evil.example.com/x.webp' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});
