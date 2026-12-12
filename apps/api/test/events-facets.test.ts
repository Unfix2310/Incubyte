import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/events/facets', () => {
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

  it('facets: empty or past-only catalog returns empty facets and null priceRangePaise', async () => {
    const app = createApp({ db, clock, config });

    await db.insert(events).values({
      code: 'TC-FCT-PAST',
      name: 'Past Event Only',
      description: '',
      venue: 'Old Venue',
      city: 'Delhi',
      category: 'theatre',
      startsAt: new Date('2026-10-17T10:00:00.000Z'),
      pricePaise: 50_000,
      capacity: 100,
      isFeatured: false,
    });

    const res = await request(app).get('/api/events/facets');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      cities: [],
      categories: [],
      priceRangePaise: { min: null, max: null },
    });
  });

  it('facets: distinct case-folded cities, category counts, and price range over upcoming events only', async () => {
    const app = createApp({ db, clock, config });

    await db.insert(events).values([
      {
        code: 'TC-FCT-PAST',
        name: 'Past Expensive Event',
        description: '',
        venue: 'Old Hall',
        city: 'Delhi',
        category: 'theatre',
        startsAt: new Date('2026-10-18T11:00:00.000Z'),
        pricePaise: 999_900,
        capacity: 50,
        isFeatured: false,
      },
      {
        code: 'TC-FCT-1',
        name: 'Indie Night',
        description: '',
        venue: 'NCPA',
        city: 'Mumbai',
        category: 'concert',
        startsAt: new Date('2026-10-20T14:00:00.000Z'),
        pricePaise: 150_000,
        capacity: 100,
        isFeatured: false,
      },
      {
        code: 'TC-FCT-2',
        name: 'Jazz Evening',
        description: '',
        venue: 'Blue Frog',
        city: 'mumbai',
        category: 'concert',
        startsAt: new Date('2026-10-21T14:00:00.000Z'),
        pricePaise: 80_000,
        capacity: 80,
        isFeatured: false,
      },
      {
        code: 'TC-FCT-3',
        name: 'Tech Conf',
        description: '',
        venue: 'BIEC',
        city: 'Bengaluru',
        category: 'conference',
        startsAt: new Date('2026-10-22T14:00:00.000Z'),
        pricePaise: 250_000,
        capacity: 200,
        isFeatured: false,
      },
    ]);

    const res = await request(app).get('/api/events/facets');

    expect(res.status).toBe(200);
    expect(res.body.cities).toEqual(['Bengaluru', 'Mumbai']);
    expect(res.body.categories).toEqual([
      { value: 'concert', count: 2 },
      { value: 'conference', count: 1 },
    ]);
    expect(res.body.priceRangePaise).toEqual({
      min: 80_000,
      max: 250_000,
    });
  });

  it('route order: "search" and "facets" precede /:id while unknown slug returns 404', async () => {
    const app = createApp({ db, clock, config });

    const searchRes = await request(app).get('/api/events/search');
    const facetsRes = await request(app).get('/api/events/facets');
    const unknownRes = await request(app).get('/api/events/not-a-uuid');

    expect(searchRes.status).toBe(200);
    expect(facetsRes.status).toBe(200);
    expect(unknownRes.status).toBe(404);
  });
});
