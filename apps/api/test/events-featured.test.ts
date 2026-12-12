import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('BR-12: featured event exclusivity', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  const baseEvent = {
    name: 'Indie Night',
    description: 'Music',
    venue: 'GMDC',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:30:00.000Z',
    pricePaise: 100_000,
    capacity: 100,
  };

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('BR-12: creating a featured event unfeatures the previous one atomically', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });

    const first = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-FEAT-1', isFeatured: true });
    expect(first.status).toBe(201);
    expect(first.body.isFeatured).toBe(true);

    const second = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...baseEvent, code: 'TC-FEAT-2', isFeatured: true });
    expect(second.status).toBe(201);
    expect(second.body.isFeatured).toBe(true);

    const [firstRow] = await db
      .select()
      .from(events)
      .where(eq(events.id, first.body.id as string));
    expect(firstRow?.isFeatured).toBe(false);
  });

  it('BR-12: DB rejects two featured rows even if the service is bypassed', async () => {
    await db.insert(events).values({
      code: 'TC-DB-1',
      name: 'First',
      venue: 'V',
      city: 'Ahmedabad',
      category: 'concert',
      startsAt: new Date('2026-10-20T14:30:00.000Z'),
      pricePaise: 1000,
      capacity: 10,
      isFeatured: true,
    });

    await expect(
      db.insert(events).values({
        code: 'TC-DB-2',
        name: 'Second',
        venue: 'V',
        city: 'Ahmedabad',
        category: 'concert',
        startsAt: new Date('2026-10-20T14:30:00.000Z'),
        pricePaise: 1000,
        capacity: 10,
        isFeatured: true,
      }),
    ).rejects.toThrow();
  });
});
