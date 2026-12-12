import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 80 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').$type<'user' | 'admin'>().notNull().default('user'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_lower_idx').on(sql`lower(${table.email})`),
    check('users_name_len_check', sql`char_length(${table.name}) BETWEEN 1 AND 80`),
    check('users_role_check', sql`${table.role} IN ('user', 'admin')`),
  ],
);

export type EventCategoryCol =
  'concert' | 'comedy' | 'sports' | 'conference' | 'theatre' | 'workshop';

export const events = pgTable(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 30 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description').notNull().default(''),
    venue: varchar('venue', { length: 120 }).notNull(),
    city: varchar('city', { length: 80 }).notNull(),
    category: text('category').$type<EventCategoryCol>().notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    pricePaise: integer('price_paise').notNull(),
    capacity: integer('capacity').notNull(),
    imageUrl: varchar('image_url', { length: 2048 }),
    isFeatured: boolean('is_featured').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('events_code_idx').on(table.code),
    uniqueIndex('events_single_featured_idx')
      .on(table.isFeatured)
      .where(sql`${table.isFeatured} = true`),
    index('events_starts_at_idx').on(table.startsAt),
    index('events_city_lower_idx').on(sql`lower(${table.city})`),
    index('events_category_idx').on(table.category),
    check('events_code_normalized_check', sql`${table.code} = upper(btrim(${table.code}))`),
    check('events_description_len_check', sql`char_length(${table.description}) <= 4000`),
    check(
      'events_category_check',
      sql`${table.category} IN ('concert', 'comedy', 'sports', 'conference', 'theatre', 'workshop')`,
    ),
    check('events_price_check', sql`${table.pricePaise} BETWEEN 1 AND 10000000`),
    check('events_capacity_check', sql`${table.capacity} BETWEEN 0 AND 100000`),
  ],
);

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    tickets: integer('tickets').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
  },
  (table) => [
    index('reservations_event_live_idx')
      .on(table.eventId, table.expiresAt)
      .where(sql`${table.releasedAt} IS NULL AND ${table.consumedAt} IS NULL`),
    index('reservations_user_created_at_idx').on(table.userId, table.createdAt),
    check('reservations_tickets_check', sql`${table.tickets} >= 1`),
    check('reservations_unit_price_check', sql`${table.unitPricePaise} BETWEEN 1 AND 10000000`),
    check(
      'reservations_terminal_state_check',
      sql`NOT (${table.releasedAt} IS NOT NULL AND ${table.consumedAt} IS NOT NULL)`,
    ),
  ],
);

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reference: varchar('reference', { length: 16 }).notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    reservationId: uuid('reservation_id').references(() => reservations.id, {
      onDelete: 'restrict',
    }),
    tickets: integer('tickets').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
    status: text('status').$type<'confirmed' | 'cancelled'>().notNull().default('confirmed'),
    bookedAt: timestamp('booked_at', { withTimezone: true }).defaultNow().notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('bookings_reference_idx').on(table.reference),
    uniqueIndex('bookings_reservation_idx').on(table.reservationId),
    index('bookings_user_booked_at_idx').on(table.userId, table.bookedAt.desc()),
    index('bookings_event_confirmed_idx')
      .on(table.eventId)
      .where(sql`${table.status} = 'confirmed'`),
    check('bookings_tickets_check', sql`${table.tickets} >= 1`),
    check(
      'bookings_total_check',
      sql`${table.totalPaise} = ${table.tickets}::bigint * ${table.unitPricePaise}`,
    ),
    check('bookings_status_check', sql`${table.status} IN ('confirmed', 'cancelled')`),
    check(
      'bookings_cancelled_at_check',
      sql`(${table.status} = 'cancelled') = (${table.cancelledAt} IS NOT NULL)`,
    ),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type ReservationRow = typeof reservations.$inferSelect;
export type NewReservationRow = typeof reservations.$inferInsert;
export type BookingRow = typeof bookings.$inferSelect;
export type NewBookingRow = typeof bookings.$inferInsert;
