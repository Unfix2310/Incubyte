import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { systemClock } from '../src/clock.js';
import { bookings, events, users } from '../src/db/schema.js';
import { runSeedCli, seedDatabase } from '../src/db/seed.js';
import { createApp } from '../src/http/app.js';
import { hashPassword, verifyPassword } from '../src/modules/auth/password.js';
import { makeTestConfig } from './helpers/app.js';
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
        adminPassword: 'Admin@1234',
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

  it('seed: assigns local WebP imageUrl paths (<= 80 KB) to all demo events and backfills null imageUrl', async () => {
    const fixedNow = new Date('2026-12-12T08:00:00.000Z');
    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });

    const allEvents = await db.select().from(events);
    expect(allEvents.length).toBeGreaterThanOrEqual(8);

    const webPublicDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../web/public',
    );
    const maxBytes = 80 * 1024;

    for (const ev of allEvents) {
      expect(ev.imageUrl).toEqual(expect.stringMatching(/^\/images\/events\/[a-z0-9-]+\.webp$/));
      const imagePath = path.join(webPublicDir, ev.imageUrl as string);
      expect(fs.existsSync(imagePath), `Missing image asset: ${imagePath}`).toBe(true);
      const buf = fs.readFileSync(imagePath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
      expect(buf.length).toBeLessThanOrEqual(maxBytes);
    }

    // Backfills existing seeded events that have null imageUrl while preserving custom URLs
    const featured = allEvents.find((ev) => ev.code === 'TC-CON-201');
    const comedy = allEvents.find((ev) => ev.code === 'TC-COM-108');
    expect(featured).toBeDefined();
    expect(comedy).toBeDefined();

    await db.update(events).set({ imageUrl: null }).where(eq(events.id, featured!.id));
    await db
      .update(events)
      .set({ imageUrl: 'https://cdn.example.com/custom-comedy.webp' })
      .where(eq(events.id, comedy!.id));

    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });

    const [featuredAfter] = await db.select().from(events).where(eq(events.id, featured!.id));
    const [comedyAfter] = await db.select().from(events).where(eq(events.id, comedy!.id));
    expect(featuredAfter?.imageUrl).toBe('/images/events/monsoon-acoustic-gala.webp');
    expect(comedyAfter?.imageUrl).toBe('https://cdn.example.com/custom-comedy.webp');
  });

  it('seed: uses Admin@1234 and Demo@1234 defaults and syncs dev passwords on re-seed', async () => {
    const fixedNow = new Date('2026-12-12T08:00:00.000Z');
    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });

    const [adminBefore] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'admin@ticketcraft.local'));
    const [demoBefore] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'demo@ticketcraft.local'));

    expect(adminBefore).toBeDefined();
    expect(demoBefore).toBeDefined();
    expect(await verifyPassword('Admin@1234', adminBefore!.passwordHash)).toBe(true);
    expect(await verifyPassword('Demo@1234', demoBefore!.passwordHash)).toBe(true);

    // Simulate an older seeded hash in dev DB and re-seed
    const oldHash = await hashPassword('change-me-in-production');
    await db.update(users).set({ passwordHash: oldHash }).where(eq(users.id, adminBefore!.id));

    await seedDatabase(db, { nodeEnv: 'development', now: fixedNow });
    const [adminAfter] = await db.select().from(users).where(eq(users.id, adminBefore!.id));
    expect(await verifyPassword('Admin@1234', adminAfter!.passwordHash)).toBe(true);
  });

  it('seed cli: rejects missing DATABASE_URL and runs migrations + seed when configured', async () => {
    await expect(runSeedCli({})).rejects.toThrow(/DATABASE_URL/i);

    const res = await runSeedCli({
      NODE_ENV: 'test',
      DATABASE_URL: getTestDatabaseUrl(),
    });
    expect(res.eventsSeeded).toBeGreaterThanOrEqual(8);
  });

  it('seed: fresh database with .env.example signs in as Admin@1234 and Demo@1234', async () => {
    const envExamplePath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../.env.example',
    );
    const parsedEnv: Record<string, string> = {};
    for (const rawLine of fs.readFileSync(envExamplePath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0) {
        parsedEnv[line.slice(0, eqIdx)] = line.slice(eqIdx + 1);
      }
    }

    expect(parsedEnv['ADMIN_PASSWORD']).toBe('Admin@1234');

    await runSeedCli({
      ...parsedEnv,
      DATABASE_URL: getTestDatabaseUrl(),
    });

    const app = createApp({ db, clock: systemClock, config: makeTestConfig() });
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ticketcraft')
      .send({ email: 'admin@ticketcraft.local', password: 'Admin@1234' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');

    const demoLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'ticketcraft')
      .send({ email: 'demo@ticketcraft.local', password: 'Demo@1234' });
    expect(demoLogin.status).toBe(200);
    expect(demoLogin.body.user.role).toBe('user');

    // Placeholder password in non-production also falls back to Admin@1234
    await truncateAll(pool);
    await seedDatabase(db, {
      nodeEnv: 'development',
      adminEmail: 'admin@ticketcraft.local',
      adminPassword: 'change-me-in-production',
    });
    const [adminRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'admin@ticketcraft.local'));
    expect(await verifyPassword('Admin@1234', adminRow!.passwordHash)).toBe(true);
  });
});
