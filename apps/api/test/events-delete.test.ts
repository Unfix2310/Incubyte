import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

describe('DELETE /api/events/:id', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('delete: requires admin (401/403) and removes an event with no bookings (204); unknown → 404', async () => {
    const app = createApp({ db, clock, config });
    const anon = await request(app)
      .delete('/api/events/00000000-0000-4000-8000-000000000999')
      .set('X-Requested-With', 'ticketcraft');
    expect(anon.status).toBe(401);

    const user = await createTestUser(app, db, { role: 'user' });
    const forbidden = await request(app)
      .delete('/api/events/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${user.token}`);
    expect(forbidden.status).toBe(403);

    const admin = await createTestUser(app, db, { role: 'admin', email: 'admin@example.com' });
    const badId = await request(app)
      .delete('/api/events/not-a-uuid')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(badId.status).toBe(404);

    const unknown = await request(app)
      .delete('/api/events/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(unknown.status).toBe(404);

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-DEL-1',
        name: 'Deletable Event',
        venue: 'GMDC',
        city: 'Ahmedabad',
        category: 'workshop',
        startsAt: '2026-10-20T14:30:00.000Z',
        pricePaise: 50_000,
        capacity: 50,
      });
    const eventId = created.body.id as string;

    const del = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(del.status).toBe(204);

    const after = await request(app).get(`/api/events/${eventId}`);
    expect(after.status).toBe(404);
  });
});
