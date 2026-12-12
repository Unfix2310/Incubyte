import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('POST /api/events', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  const validEvent = {
    code: '  tc-ahm-1018 ',
    name: 'Prateek Kuhad: Silhouettes Tour',
    description: 'Live indie acoustic set',
    venue: 'GMDC Ground',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 149_900,
    capacity: 200,
    imageUrl: 'https://cdn.example.com/concert.webp',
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

  it('create: only admin (401/403)', async () => {
    const app = createApp({ db, clock, config });
    const anon = await request(app)
      .post('/api/events')
      .set('X-Requested-With', 'ticketcraft')
      .send(validEvent);
    expect(anon.status).toBe(401);

    const regular = await createTestUser(app, db, { role: 'user' });
    const forbidden = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${regular.token}`)
      .send(validEvent);
    expect(forbidden.status).toBe(403);
  });

  it('create: persists normalized code and returns derived seatsAvailable == capacity', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send(validEvent);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      code: 'TC-AHM-1018',
      name: validEvent.name,
      venue: validEvent.venue,
      city: validEvent.city,
      category: 'concert',
      startsAt: '2026-10-20T14:30:00.000Z',
      pricePaise: 149_900,
      capacity: 200,
      seatsAvailable: 200,
      availability: 'available',
      bookable: true,
      isFeatured: false,
    });
    expect(res.body.id).toEqual(expect.any(String));
  });

  it('BR-02: capacity 0 is accepted; availability is coming_soon and not bookable', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...validEvent, code: 'TC-SOON-1', capacity: 0 });

    expect(res.status).toBe(201);
    expect(res.body.capacity).toBe(0);
    expect(res.body.seatsAvailable).toBe(0);
    expect(res.body.availability).toBe('coming_soon');
    expect(res.body.bookable).toBe(false);
  });

  it.each([
    ['past startsAt', { startsAt: '2026-10-18T11:59:00.000Z' }],
    ['price 0', { pricePaise: 0 }],
    ['price > max', { pricePaise: 10_000_001 }],
    ['capacity -1', { capacity: -1 }],
    ['capacity > max', { capacity: 100_001 }],
    ['bad category', { category: 'opera' }],
    ['empty city', { city: '  ' }],
    ['http:// imageUrl', { imageUrl: 'http://cdn.example.com/a.webp' }],
    ['javascript: imageUrl', { imageUrl: 'javascript:alert(1)' }],
  ])('BR-02: rejects %s', async (_label, override) => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...validEvent, ...override });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('BR-01: create with duplicate code → 409 EVENT_CODE_TAKEN (case-insensitive)', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const first = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...validEvent, code: 'tc-1' });
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...validEvent, code: 'TC-1' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EVENT_CODE_TAKEN');
  });

  it('BR-01: two parallel creates of same code → one 201, one 409', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ ...validEvent, code: 'TC-RACE-1' }),
      request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ ...validEvent, code: 'tc-race-1' }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
  });
});
