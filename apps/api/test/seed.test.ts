import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookings, events, users } from '../src/db/schema.js';
import { runSeedCli, seedDatabase } from '../src/db/seed.js';
import { createTestDb, getTestDatabaseUrl, migrateTestDb, truncateAll } from './helpers/db.js';

describe('db seed', () => {
  const { pool, db } = createTestDb();

  beforeAll(async () => {
    await migrateTestDb(db);
  });

  beforeEach(async () => {
    await truncateAll(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('seed: refuses production without explicit ADMIN_EMAIL and ADMIN_PASSWORD', async () => {
    await expect(
      seedDatabase(db, {
        nodeEnv: 'production',
      }),
    ).rejects.toThrow(/ADMIN_EMAIL|ADMIN_PASSWORD/i);

    await expect(
      seedDatabase(db, {
        nodeEnv: 'production',
        adminEmail: 'admin@ticketcraft.local',
        adminPassword: 'change-me-in-production',
      }),
    ).rejects.toThrow(/ADMIN_PASSWORD|default/i);

    await expect(
      seedDatabase(db, {
        nodeEnv: 'production',
        adminEmail: 'admin@ticketcraft.local',
        adminPassword: 'AdminPass123!',
      }),
    ).rejects.toThrow(/ADMIN_PASSWORD|default/i);
  });

  it('seed: populates admin, demo user, upcoming, started, sold-out, and featured events', async () => {
    const fixedNow = new Date('2026-12-12T08:00:00.000Z');
    const result = await seedDatabase(db, {
      nodeEnv: 'development',
      now: fixedNow,
    });

    expect(result.adminEmail).toBe('admin@ticketcraft.local');
    expect(result.eventsSeeded).toBeGreaterThanOrEqual(8);

    const allUsers = await db.select().from(users);
    const admin = allUsers.find((u) => u.role === 'admin');
    const demoUser = allUsers.find((u) => u.email === 'demo@ticketcraft.local');
    expect(admin?.email).toBe('admin@ticketcraft.local');
    expect(demoUser?.role).toBe('user');

    const allEvents = await db.select().from(events);
    const featured = allEvents.filter((e) => e.isFeatured);
    const started = allEvents.filter((e) => e.startsAt <= fixedNow);

    // Check sold-out status via bookings on a finite-capacity event
    const allBookings = await db.select().from(bookings);
    const soldOutEvent = allEvents.find((ev) => {
      const booked = allBookings
        .filter((b) => b.eventId === ev.id && b.status === 'confirmed')
        .reduce((acc, b) => acc + b.tickets, 0);
      return ev.startsAt > fixedNow && ev.capacity - booked === 0;
    });

    expect(featured).toHaveLength(1);
    expect(started.length).toBeGreaterThanOrEqual(1);
    expect(soldOutEvent).toBeDefined();
    expect(allBookings.length).toBeGreaterThanOrEqual(2);
  });

  it('seed: is idempotent when executed multiple times', async () => {
    const fixedNow = new Date('2026-12-12T08:00:00.000Z');
    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });
    const usersFirst = await db.select().from(users);
    const eventsFirst = await db.select().from(events);
    const bookingsFirst = await db.select().from(bookings);

    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });
    const usersSecond = await db.select().from(users);
    const eventsSecond = await db.select().from(events);
    const bookingsSecond = await db.select().from(bookings);

    expect(usersSecond).toHaveLength(usersFirst.length);
    expect(eventsSecond).toHaveLength(eventsFirst.length);
    expect(bookingsSecond).toHaveLength(bookingsFirst.length);

    const admins = await db.select().from(users).where(eq(users.role, 'admin'));
    expect(admins).toHaveLength(1);
  });

  it('seed cli: rejects missing DATABASE_URL and runs migrations + seed when configured', async () => {
    await expect(runSeedCli({})).rejects.toThrow(/DATABASE_URL/i);

    const res = await runSeedCli({
      NODE_ENV: 'test',
      DATABASE_URL: getTestDatabaseUrl(),
    });
    expect(res.eventsSeeded).toBeGreaterThanOrEqual(8);
  });
});
