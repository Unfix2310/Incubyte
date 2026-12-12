import { and, eq, gt, isNull } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookings, events, reservations } from '../src/db/schema.js';
import { createApp } from '../src/http/app.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';
import { createTestUser } from './helpers/auth.js';
import { createTestDb, migrateTestDb, truncateAll } from './helpers/db.js';

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Reservation state-machine concurrency invariant (S14)', () => {
  const { pool, db } = createTestDb();
  const clock = makeFixedClock('2026-10-18T12:00:00.000Z');
  const config = makeTestConfig({
    RESERVATION_CREATES_PER_10_MIN: '500',
    MAX_LIVE_HOLDS_PER_USER: '50',
  });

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

  it('invariant: after 200 random concurrent reserve/confirm/release/cancel/add-seats ops, confirmed + live <= capacity', async () => {
    const app = createApp({ db, clock, config });
    const admin = await createTestUser(app, db, { role: 'admin' });
    const users = await Promise.all(
      Array.from({ length: 12 }, (_, idx) =>
        createTestUser(app, db, { email: `fuzz-${idx}@example.com` }),
      ),
    );

    const created = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: 'TC-INV-1',
        name: 'Invariant Chaos Night',
        venue: 'Arena',
        city: 'Mumbai',
        category: 'concert',
        startsAt: '2026-10-19T12:00:00.000Z',
        pricePaise: 100_000,
        capacity: 15,
      });
    const eventId = created.body.id as string;

    const rng = createRng(20261212);
    const activeHolds: Array<{ id: string; userIdx: number }> = [];
    const activeBookings: Array<{ id: string; userIdx: number }> = [];

    // 20 concurrent batches x 10 operations = 200 total operations
    for (let wave = 0; wave < 20; wave += 1) {
      const ops: Array<Promise<void>> = [];

      for (let i = 0; i < 10; i += 1) {
        const roll = rng();
        const userIdx = Math.floor(rng() * users.length);
        const actor = users[userIdx]!;

        if (roll < 0.45) {
          const tickets = Math.floor(rng() * 3) + 1;
          ops.push(
            request(app)
              .post(`/api/events/${eventId}/reservations`)
              .set('Authorization', `Bearer ${actor.token}`)
              .send({ tickets })
              .then((res) => {
                expect(res.status).toBeLessThan(500);
                if (res.status === 201) {
                  activeHolds.push({ id: res.body.id as string, userIdx });
                }
              }),
          );
        } else if (roll < 0.7 && activeHolds.length > 0) {
          const pick = activeHolds[Math.floor(rng() * activeHolds.length)]!;
          const owner = users[pick.userIdx]!;
          ops.push(
            request(app)
              .post(`/api/reservations/${pick.id}/confirm`)
              .set('Authorization', `Bearer ${owner.token}`)
              .then((res) => {
                expect(res.status).toBeLessThan(500);
                if (res.status === 201) {
                  activeBookings.push({ id: res.body.id as string, userIdx: pick.userIdx });
                }
              }),
          );
        } else if (roll < 0.85 && activeHolds.length > 0) {
          const pick = activeHolds[Math.floor(rng() * activeHolds.length)]!;
          const owner = users[pick.userIdx]!;
          ops.push(
            request(app)
              .delete(`/api/reservations/${pick.id}`)
              .set('Authorization', `Bearer ${owner.token}`)
              .then((res) => {
                expect(res.status).toBeLessThan(500);
              }),
          );
        } else if (roll < 0.95 && activeBookings.length > 0) {
          const pick = activeBookings[Math.floor(rng() * activeBookings.length)]!;
          const owner = users[pick.userIdx]!;
          ops.push(
            request(app)
              .post(`/api/bookings/${pick.id}/cancel`)
              .set('Authorization', `Bearer ${owner.token}`)
              .then((res) => {
                expect(res.status).toBeLessThan(500);
              }),
          );
        } else {
          ops.push(
            request(app)
              .post(`/api/events/${eventId}/add-seats`)
              .set('Authorization', `Bearer ${admin.token}`)
              .send({ seats: 1 })
              .then((res) => {
                expect(res.status).toBeLessThan(500);
              }),
          );
        }
      }

      await Promise.all(ops);

      // Advance time periodically so holds naturally expire amidst traffic
      if (wave % 5 === 4) {
        clock.setNow(new Date(clock.now().getTime() + 180 * 1000));
      }

      const [ev] = await db.select().from(events).where(eq(events.id, eventId));
      const confirmedRows = await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.eventId, eventId), eq(bookings.status, 'confirmed')));
      const liveHoldRows = await db
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.eventId, eventId),
            isNull(reservations.releasedAt),
            isNull(reservations.consumedAt),
            gt(reservations.expiresAt, clock.now()),
          ),
        );

      const sold = confirmedRows.reduce((sum, r) => sum + r.tickets, 0);
      const held = liveHoldRows.reduce((sum, r) => sum + r.tickets, 0);
      expect(sold + held).toBeLessThanOrEqual(ev!.capacity);

      const publicEv = await request(app).get(`/api/events/${eventId}`);
      expect(publicEv.body.seatsAvailable).toBeGreaterThanOrEqual(0);
      expect(publicEv.body.seatsAvailable).toBe(ev!.capacity - sold - held);
    }
  });
});
