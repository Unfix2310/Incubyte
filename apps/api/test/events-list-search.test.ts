import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('GET /api/events and /api/events/search', () => {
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

  async function seedCatalog() {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const user = await createTestUser(app, db, { role: 'user', email: 'viewer@example.com' });

    const inserted = await db
      .insert(events)
      .values([
        {
          code: 'TC-PAST',
          name: 'Yesterday Show',
          description: '',
          venue: 'Old Grounds',
          city: 'Mumbai',
          category: 'concert',
          startsAt: new Date('2026-10-17T14:00:00.000Z'),
          pricePaise: 100_000,
          capacity: 50,
          isFeatured: false,
        },
        {
          code: 'TC-NOW',
          name: 'Started Right Now',
          description: '',
          venue: 'Club Zero',
          city: 'Mumbai',
          category: 'comedy',
          startsAt: new Date('2026-10-18T12:00:00.000Z'),
          pricePaise: 50_000,
          capacity: 20,
          isFeatured: false,
        },
        {
          code: 'TC-EARLY-1',
          name: '100% Indie_Night',
          description: '',
          venue: 'NCPA Tata Theatre',
          city: 'Mumbai',
          category: 'concert',
          startsAt: new Date('2026-10-20T18:00:00.000Z'), // 2026-10-20 23:30 IST
          pricePaise: 150_000,
          capacity: 100,
          isFeatured: true,
        },
        {
          code: 'TC-EARLY-2',
          name: 'Midnight Comedy Jam',
          description: '',
          venue: 'The Habitat 100%',
          city: 'Mumbai',
          category: 'comedy',
          startsAt: new Date('2026-10-20T19:00:00.000Z'), // 2026-10-21 00:30 IST
          pricePaise: 75_000,
          capacity: 80,
          isFeatured: false,
        },
        {
          code: 'TC-TIE-A',
          name: 'Tech Summit Alpha',
          description: '',
          venue: 'BIEC Hall',
          city: 'Bengaluru',
          category: 'conference',
          startsAt: new Date('2026-10-22T10:00:00.000Z'),
          pricePaise: 250_000,
          capacity: 200,
          isFeatured: false,
        },
        {
          code: 'TC-TIE-B',
          name: 'Clay Workshop',
          description: '',
          venue: 'Studio Potters',
          city: 'Pune',
          category: 'workshop',
          startsAt: new Date('2026-10-22T10:00:00.000Z'),
          pricePaise: 75_000,
          capacity: 25,
          isFeatured: false,
        },
      ])
      .returning();

    return { app, admin, user, inserted };
  }

  it('BR-13: public list returns only upcoming events sorted by startsAt asc with id tie-breaker', async () => {
    const { app, inserted } = await seedCatalog();
    const upcoming = inserted.filter((e) => e.startsAt.getTime() > clock.now().getTime());
    const expectedIds = [...upcoming]
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id))
      .map((e) => e.id);

    const res = await request(app).get('/api/events');

    expect(res.status).toBe(200);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(12);
    expect(res.body.total).toBe(4);
    expect(res.body.items.map((item: { id: string }) => item.id)).toEqual(expectedIds);
    expect(res.body.items[0]).not.toHaveProperty('ticketsSold');
  });

  it('list: sort=priceAsc and sort=priceDesc order events by pricePaise with id tie-breaker', async () => {
    const { app, inserted } = await seedCatalog();
    const upcoming = inserted.filter((e) => e.startsAt.getTime() > clock.now().getTime());

    const ascRes = await request(app).get('/api/events?sort=priceAsc');
    expect(ascRes.status).toBe(200);
    expect(ascRes.body.items.map((e: { id: string }) => e.id)).toEqual(
      [...upcoming]
        .sort((a, b) => a.pricePaise - b.pricePaise || a.id.localeCompare(b.id))
        .map((e) => e.id),
    );

    const descRes = await request(app).get('/api/events?sort=priceDesc');
    expect(descRes.status).toBe(200);
    expect(descRes.body.items.map((e: { id: string }) => e.id)).toEqual(
      [...upcoming]
        .sort((a, b) => b.pricePaise - a.pricePaise || a.id.localeCompare(b.id))
        .map((e) => e.id),
    );
  });

  it('search: q matches name or venue case-insensitively and treats % and _ literally', async () => {
    const { app } = await seedCatalog();

    // Literal % matches only events containing "%" in name or venue, NOT every event
    const pctRes = await request(app).get('/api/events/search?q=' + encodeURIComponent('100%'));
    expect(pctRes.status).toBe(200);
    expect(pctRes.body.items.map((e: { code: string }) => e.code).sort()).toEqual([
      'TC-EARLY-1',
      'TC-EARLY-2',
    ]);

    // Literal _ matches "100% Indie_Night" only, NOT spaces/other single chars
    const underRes = await request(app).get(
      '/api/events/search?q=' + encodeURIComponent('indie_night'),
    );
    expect(underRes.status).toBe(200);
    expect(underRes.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-1']);

    // Venue case-insensitive match
    const venueRes = await request(app).get('/api/events/search?q=ncpa');
    expect(venueRes.status).toBe(200);
    expect(venueRes.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-1']);
  });

  it('search: filters venue, city (case-insensitive exact), and category (single and comma list)', async () => {
    const { app } = await seedCatalog();

    const venueRes = await request(app).get('/api/events?venue=habitat');
    expect(venueRes.status).toBe(200);
    expect(venueRes.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-2']);

    // Partial city should NOT match because city is case-insensitive exact
    const partialCity = await request(app).get('/api/events?city=Mumb');
    expect(partialCity.status).toBe(200);
    expect(partialCity.body.items).toEqual([]);

    const exactCity = await request(app).get('/api/events?city=mUmBaI');
    expect(exactCity.status).toBe(200);
    expect(exactCity.body.total).toBe(2);

    const singleCat = await request(app).get('/api/events?category=workshop');
    expect(singleCat.status).toBe(200);
    expect(singleCat.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-TIE-B']);

    const multiCat = await request(app).get('/api/events?category=concert,conference');
    expect(multiCat.status).toBe(200);
    expect(multiCat.body.items.map((e: { code: string }) => e.code)).toEqual([
      'TC-EARLY-1',
      'TC-TIE-A',
    ]);
  });

  it('search: dateFrom/dateTo use IST day bounds across 23:30 IST and 00:30 IST next day', async () => {
    const { app } = await seedCatalog();

    // 2026-10-20 IST includes 23:30 IST (18:00Z), excludes 00:30 IST next day (19:00Z)
    const day20 = await request(app).get('/api/events?dateFrom=2026-10-20&dateTo=2026-10-20');
    expect(day20.status).toBe(200);
    expect(day20.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-1']);

    // 2026-10-21 IST includes 00:30 IST (19:00Z on 20th UTC)
    const day21 = await request(app).get('/api/events?dateFrom=2026-10-21&dateTo=2026-10-21');
    expect(day21.status).toBe(200);
    expect(day21.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-2']);
  });

  it('search: minPricePaise/maxPricePaise are inclusive and min > max returns 400 VALIDATION_ERROR', async () => {
    const { app } = await seedCatalog();

    const rangeRes = await request(app).get('/api/events?minPricePaise=75000&maxPricePaise=150000');
    expect(rangeRes.status).toBe(200);
    expect(rangeRes.body.items.map((e: { code: string }) => e.code).sort()).toEqual([
      'TC-EARLY-1',
      'TC-EARLY-2',
      'TC-TIE-B',
    ]);

    const invalidRange = await request(app).get(
      '/api/events?minPricePaise=200000&maxPricePaise=100000',
    );
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('search: filters combine with AND and featured=true/false partitions properly', async () => {
    const { app } = await seedCatalog();

    const combined = await request(app).get(
      '/api/events/search?city=mumbai&category=concert,comedy&minPricePaise=100000',
    );
    expect(combined.status).toBe(200);
    expect(combined.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-1']);

    const featTrue = await request(app).get('/api/events?featured=true');
    expect(featTrue.status).toBe(200);
    expect(featTrue.body.items.map((e: { code: string }) => e.code)).toEqual(['TC-EARLY-1']);

    const featFalse = await request(app).get('/api/events?featured=false');
    expect(featFalse.status).toBe(200);
    expect(featFalse.body.total).toBe(3);
    expect(featFalse.body.items.every((e: { isFeatured: boolean }) => !e.isFeatured)).toBe(true);
  });

  it('pagination: page and pageSize paginate total and reject pageSize > 50 with 400', async () => {
    const { app } = await seedCatalog();

    const page1 = await request(app).get('/api/events?page=1&pageSize=2');
    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(4);
    expect(page1.body.page).toBe(1);
    expect(page1.body.pageSize).toBe(2);
    expect(page1.body.items).toHaveLength(2);

    const page2 = await request(app).get('/api/events?page=2&pageSize=2');
    expect(page2.status).toBe(200);
    expect(page2.body.items).toHaveLength(2);
    expect(page2.body.items[0].id).not.toBe(page1.body.items[0].id);

    const tooLarge = await request(app).get('/api/events?pageSize=51');
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('scope=all: rejects non-admin and anonymous with 403; admin sees past events with ticketsSold/ticketsHeld', async () => {
    const { app, admin, user, inserted } = await seedCatalog();
    const upcomingEvent = inserted.find((e) => e.code === 'TC-EARLY-1')!;

    await request(app)
      .post(`/api/events/${upcomingEvent.id}/book`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ tickets: 3 });

    const anonRes = await request(app).get('/api/events?scope=all');
    expect(anonRes.status).toBe(403);
    expect(anonRes.body.error.code).toBe('FORBIDDEN');

    const userRes = await request(app)
      .get('/api/events?scope=all')
      .set('Authorization', `Bearer ${user.token}`);
    expect(userRes.status).toBe(403);
    expect(userRes.body.error.code).toBe('FORBIDDEN');

    const adminRes = await request(app)
      .get('/api/events?scope=all')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.total).toBe(6);

    const early1 = adminRes.body.items.find((e: { code: string }) => e.code === 'TC-EARLY-1');
    expect(early1.ticketsSold).toBe(3);
    expect(early1.ticketsHeld).toBe(0);
    expect(early1.seatsAvailable).toBe(97);
  });
});
