import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { loadOptionalEnvFiles, resolveDbEnvCandidates } from '../config/env.js';
import { hashPassword } from '../modules/auth/password.js';
import { createDb, createPool, type Database } from './client.js';
import { runMigrations } from './migrate.js';
import { bookings, events, users, type EventCategoryCol } from './schema.js';

export interface SeedOptions {
  nodeEnv: string;
  adminEmail?: string | undefined;
  adminPassword?: string | undefined;
  demoUserEmail?: string | undefined;
  demoUserPassword?: string | undefined;
  now?: Date | undefined;
}

export interface SeedResult {
  adminEmail: string;
  demoUserEmail: string;
  eventsSeeded: number;
}

const DEFAULT_ADMIN_EMAIL = 'admin@ticketcraft.local';
const DEFAULT_ADMIN_PASSWORD = 'Admin@1234';
const DEFAULT_DEMO_EMAIL = 'demo@ticketcraft.local';
const DEFAULT_DEMO_PASSWORD = 'Demo@1234';
const PLACEHOLDER_PASSWORDS = new Set([
  'change-me-in-production',
  'changeme',
  'password',
  DEFAULT_ADMIN_PASSWORD.toLowerCase(),
]);
const DAY_MS = 24 * 60 * 60 * 1000;

interface SeedEventSpec {
  code: string;
  name: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategoryCol;
  offsetDays: number;
  pricePaise: number;
  capacity: number;
  imageUrl: string;
  isFeatured: boolean;
}

const SEED_EVENTS: SeedEventSpec[] = [
  {
    code: 'TC-CON-201',
    name: 'Monsoon Acoustic Gala',
    description:
      'An intimate candlelit acoustic showcase featuring independent Indian folk and Classical ensembles at Tata Theatre.',
    venue: 'NCPA Tata Theatre',
    city: 'Mumbai',
    category: 'concert',
    offsetDays: 7,
    pricePaise: 150000,
    capacity: 120,
    imageUrl: '/images/events/monsoon-acoustic-gala.webp',
    isFeatured: true,
  },
  {
    code: 'TC-COM-108',
    name: 'Midnight Comedy Collective',
    description:
      'Five sharpest stand-up comics from Bengaluru and Mumbai testing brand-new hour sets live on stage.',
    venue: 'Chowdiah Memorial Hall',
    city: 'Bengaluru',
    category: 'comedy',
    offsetDays: 5,
    pricePaise: 79900,
    capacity: 22,
    imageUrl: '/images/events/midnight-comedy-collective.webp',
    isFeatured: false,
  },
  {
    code: 'TC-CNF-302',
    name: 'Indie Systems Summit 2026',
    description:
      'Practical distributed systems, database locking, and web performance talks by practicing principal engineers.',
    venue: 'NIMHANS Convention Centre',
    city: 'Bengaluru',
    category: 'conference',
    offsetDays: 14,
    pricePaise: 299900,
    capacity: 250,
    imageUrl: '/images/events/indie-systems-summit.webp',
    isFeatured: false,
  },
  {
    code: 'TC-THE-501',
    name: 'Prithvi Repertory: Glass Menagerie',
    description:
      'Award-winning chamber theatre production staged in-the-round with live violin accompaniment.',
    venue: 'Prithvi Theatre',
    city: 'Mumbai',
    category: 'theatre',
    offsetDays: 6,
    pricePaise: 95000,
    capacity: 6,
    imageUrl: '/images/events/prithvi-glass-menagerie.webp',
    isFeatured: false,
  },
  {
    code: 'TC-SPT-610',
    name: 'Deccan Floodlight Badminton Open',
    description:
      'National circuit quarter-finals and exhibition doubles matches under championship arena lighting.',
    venue: 'Gachibowli Indoor Stadium',
    city: 'Hyderabad',
    category: 'sports',
    offsetDays: 18,
    pricePaise: 65000,
    capacity: 400,
    imageUrl: '/images/events/deccan-badminton-open.webp',
    isFeatured: false,
  },
  {
    code: 'TC-WRK-405',
    name: 'Letterpress & Poster Craft Intensive',
    description:
      'Hands-on weekend printmaking workshop covering handset type lockups, ink mixing, and two-colour pulls.',
    venue: 'Bhandarkar Studio',
    city: 'Pune',
    category: 'workshop',
    offsetDays: 11,
    pricePaise: 180000,
    capacity: 18,
    imageUrl: '/images/events/letterpress-poster-craft.webp',
    isFeatured: false,
  },
  {
    code: 'TC-CON-215',
    name: 'Winter Sufi & Qawwali Evening',
    description:
      'Traditional acoustic ensemble performing classical poetry and contemporary Sufi arrangements.',
    venue: 'Kamani Auditorium',
    city: 'New Delhi',
    category: 'concert',
    offsetDays: 21,
    pricePaise: 125000,
    capacity: 180,
    imageUrl: '/images/events/winter-sufi-qawwali.webp',
    isFeatured: false,
  },
  {
    code: 'TC-WRK-401',
    name: 'Analog Synth Foundations (Past)',
    description: 'Introductory subtractive synthesis lab that already concluded earlier this week.',
    venue: 'AntiSOCIAL',
    city: 'Mumbai',
    category: 'workshop',
    offsetDays: -2,
    pricePaise: 120000,
    capacity: 30,
    imageUrl: '/images/events/analog-synth-foundations.webp',
    isFeatured: false,
  },
];

function resolveCredentials(options: SeedOptions): {
  adminEmail: string;
  adminPassword: string;
  demoUserEmail: string;
  demoUserPassword: string;
} {
  const adminEmail = options.adminEmail?.trim().toLowerCase() ?? '';
  const adminPassword = options.adminPassword?.trim() ?? '';

  if (options.nodeEnv === 'production') {
    if (!adminEmail || !adminPassword) {
      throw new Error('Production seed requires ADMIN_EMAIL and ADMIN_PASSWORD to be set.');
    }
    if (PLACEHOLDER_PASSWORDS.has(adminPassword.toLowerCase())) {
      throw new Error(
        'Production seed refused: ADMIN_PASSWORD must not use the default placeholder.',
      );
    }
  }

  const resolvedAdminPassword =
    adminPassword && !PLACEHOLDER_PASSWORDS.has(adminPassword.toLowerCase())
      ? adminPassword
      : DEFAULT_ADMIN_PASSWORD;

  return {
    adminEmail: adminEmail || DEFAULT_ADMIN_EMAIL,
    adminPassword: resolvedAdminPassword,
    demoUserEmail: options.demoUserEmail?.trim().toLowerCase() || DEFAULT_DEMO_EMAIL,
    demoUserPassword: options.demoUserPassword?.trim() || DEFAULT_DEMO_PASSWORD,
  };
}

async function ensureSeedUser(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  params: {
    name: string;
    email: string;
    passwordHash: string;
    role: 'admin' | 'user';
    syncPasswordIfExists: boolean;
  },
): Promise<void> {
  const inserted = await tx
    .insert(users)
    .values({
      name: params.name,
      email: params.email,
      passwordHash: params.passwordHash,
      role: params.role,
    })
    .onConflictDoNothing()
    .returning({ id: users.id });

  if (inserted.length === 0 && params.syncPasswordIfExists) {
    // Keep local non-production seeded credentials synced when .env or defaults change
    await tx
      .update(users)
      .set({ passwordHash: params.passwordHash })
      .where(sql`lower(${users.email}) = ${params.email}`);
  }
}

export async function seedDatabase(db: Database, options: SeedOptions): Promise<SeedResult> {
  const creds = resolveCredentials(options);
  const now = options.now ?? new Date();
  const [adminHash, demoHash] = await Promise.all([
    hashPassword(creds.adminPassword),
    hashPassword(creds.demoUserPassword),
  ]);
  const syncPasswordIfExists = options.nodeEnv !== 'production';

  await db.transaction(async (tx) => {
    await ensureSeedUser(tx, {
      name: 'TicketCraft Admin',
      email: creds.adminEmail,
      passwordHash: adminHash,
      role: 'admin',
      syncPasswordIfExists,
    });

    await ensureSeedUser(tx, {
      name: 'Asha Verma',
      email: creds.demoUserEmail,
      passwordHash: demoHash,
      role: 'user',
      syncPasswordIfExists,
    });

    const [existingFeatured] = await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.isFeatured, true))
      .limit(1);

    for (const item of SEED_EVENTS) {
      const startsAt = new Date(now.getTime() + item.offsetDays * DAY_MS);
      const shouldFeature = item.isFeatured && !existingFeatured;

      const inserted = await tx
        .insert(events)
        .values({
          code: item.code,
          name: item.name,
          description: item.description,
          venue: item.venue,
          city: item.city,
          category: item.category,
          startsAt,
          pricePaise: item.pricePaise,
          capacity: item.capacity,
          imageUrl: item.imageUrl,
          isFeatured: shouldFeature,
        })
        .onConflictDoNothing({ target: events.code })
        .returning({ id: events.id });

      if (inserted.length === 0) {
        // Backfill seeded event photos if null without overwriting admin-edited imageUrl values
        await tx
          .update(events)
          .set({ imageUrl: item.imageUrl })
          .where(and(eq(events.code, item.code), isNull(events.imageUrl)));
      }
    }

    const [demoUser] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${creds.demoUserEmail}`)
      .limit(1);

    if (!demoUser) {
      return;
    }

    const eventRows = await tx
      .select({
        id: events.id,
        code: events.code,
        pricePaise: events.pricePaise,
      })
      .from(events);
    const byCode = new Map(eventRows.map((ev) => [ev.code, ev]));

    const seedBookings: Array<{
      reference: string;
      code: string;
      tickets: number;
      status: 'confirmed' | 'cancelled';
      offsetDays: number;
    }> = [
      // Fills all 6 capacity on TC-THE-501 so one upcoming event is sold out (0 seats left).
      {
        reference: 'TC-SEED-0001',
        code: 'TC-THE-501',
        tickets: 6,
        status: 'confirmed',
        offsetDays: -1,
      },
      // Leaves 14/22 seats on TC-COM-108 so it displays the "Few left" state (<= 20 threshold).
      {
        reference: 'TC-SEED-0002',
        code: 'TC-COM-108',
        tickets: 8,
        status: 'confirmed',
        offsetDays: -1,
      },
      // Demo upcoming confirmed booking on the featured gala.
      {
        reference: 'TC-SEED-0003',
        code: 'TC-CON-201',
        tickets: 2,
        status: 'confirmed',
        offsetDays: -1,
      },
      // Past booking so "Past" tab also has data out of the box.
      {
        reference: 'TC-SEED-0004',
        code: 'TC-WRK-401',
        tickets: 1,
        status: 'confirmed',
        offsetDays: -4,
      },
    ];

    for (const b of seedBookings) {
      const targetEvent = byCode.get(b.code);
      if (!targetEvent) continue;

      const bookedAt = new Date(now.getTime() + b.offsetDays * DAY_MS);
      await tx
        .insert(bookings)
        .values({
          reference: b.reference,
          userId: demoUser.id,
          eventId: targetEvent.id,
          tickets: b.tickets,
          unitPricePaise: targetEvent.pricePaise,
          totalPaise: b.tickets * targetEvent.pricePaise,
          status: b.status,
          bookedAt,
          cancelledAt: null,
        })
        .onConflictDoNothing({ target: bookings.reference });
    }
  });

  return {
    adminEmail: creds.adminEmail,
    demoUserEmail: creds.demoUserEmail,
    eventsSeeded: SEED_EVENTS.length,
  };
}

export async function runSeedCli(env: NodeJS.ProcessEnv = process.env): Promise<SeedResult> {
  const url = env['DATABASE_URL'];
  if (!url) {
    throw new Error('DATABASE_URL is required');
  }
  const pool = createPool(url, 2);
  try {
    const db = createDb(pool);
    await runMigrations(db);
    return await seedDatabase(db, {
      nodeEnv: env['NODE_ENV'] ?? 'development',
      adminEmail: env['ADMIN_EMAIL'],
      adminPassword: env['ADMIN_PASSWORD'],
    });
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  loadOptionalEnvFiles(resolveDbEnvCandidates(path.dirname(fileURLToPath(import.meta.url))));
  try {
    const res = await runSeedCli(process.env);
    process.stdout.write(
      `Seeded ${res.eventsSeeded} events (admin=${res.adminEmail}, demo=${res.demoUserEmail})\n`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
