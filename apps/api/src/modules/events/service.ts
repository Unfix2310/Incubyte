import {
  AppError,
  computeSeatsAvailable,
  ERROR_CODES,
  eventAvailability,
  isEventBookable,
  istDayBounds,
  isUpcoming,
  type EventAvailability,
  type EventBodyInput,
  type EventCategory,
  type ListEventsQuery,
} from '@ticketcraft/shared';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { isPgUniqueViolation } from '../../db/errors.js';
import { bookings, events, reservations, type EventRow } from '../../db/schema.js';
import { isUuid } from '../../http/validate.js';

export interface PublicEvent {
  id: string;
  code: string;
  name: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  pricePaise: number;
  capacity: number;
  seatsAvailable: number;
  imageUrl: string | null;
  isFeatured: boolean;
  availability: EventAvailability;
  bookable: boolean;
}

export interface AdminEvent extends PublicEvent {
  ticketsSold: number;
  ticketsHeld: number;
}

export interface ListEventsResult {
  items: Array<PublicEvent | AdminEvent>;
  page: number;
  pageSize: number;
  total: number;
}

export interface EventFacets {
  cities: string[];
  categories: Array<{ value: EventCategory; count: number }>;
  priceRangePaise: {
    min: number | null;
    max: number | null;
  };
}

export interface EventServiceDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function serializeEvent(
  row: EventRow,
  opts: {
    ticketsSold: number;
    ticketsHeld: number;
    now: Date;
    fewLeftThreshold: number;
  },
): PublicEvent {
  const seatsAvailable = computeSeatsAvailable(row.capacity, opts.ticketsSold, opts.ticketsHeld);
  const availability = eventAvailability(
    { capacity: row.capacity, seatsAvailable, startsAt: row.startsAt },
    opts.now,
    opts.fewLeftThreshold,
  );
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    venue: row.venue,
    city: row.city,
    category: row.category,
    startsAt: row.startsAt.toISOString(),
    pricePaise: row.pricePaise,
    capacity: row.capacity,
    seatsAvailable,
    imageUrl: row.imageUrl,
    isFeatured: row.isFeatured,
    availability,
    bookable: isEventBookable(availability),
  };
}

export async function createEvent(
  deps: EventServiceDeps,
  input: EventBodyInput,
): Promise<PublicEvent> {
  const now = deps.clock.now();
  try {
    const created = await deps.db.transaction(async (tx) => {
      if (input.isFeatured) {
        // BR-12: unfeature any existing featured event atomically in the same transaction
        await tx
          .update(events)
          .set({ isFeatured: false, updatedAt: now })
          .where(eq(events.isFeatured, true));
      }

      const [row] = await tx
        .insert(events)
        .values({
          code: input.code,
          name: input.name,
          description: input.description,
          venue: input.venue,
          city: input.city,
          category: input.category,
          startsAt: new Date(input.startsAt),
          pricePaise: input.pricePaise,
          capacity: input.capacity,
          imageUrl: input.imageUrl,
          isFeatured: input.isFeatured,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!row) {
        throw new Error('Insert returned no event row');
      }
      return row;
    });

    return serializeEvent(created, {
      ticketsSold: 0,
      ticketsHeld: 0,
      now,
      fewLeftThreshold: deps.config.FEW_LEFT_THRESHOLD,
    });
  } catch (err) {
    if (isPgUniqueViolation(err, 'events_code_idx')) {
      throw new AppError(
        'EVENT_CODE_TAKEN',
        ERROR_CODES.EVENT_CODE_TAKEN,
        `An event with code "${input.code}" already exists.`,
      );
    }
    throw err;
  }
}

type DbOrTx = Pick<Database, 'select'>;

export async function getConfirmedTicketsForEvent(db: DbOrTx, eventId: string): Promise<number> {
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${bookings.tickets}), 0)::int`,
    })
    .from(bookings)
    .where(and(eq(bookings.eventId, eventId), eq(bookings.status, 'confirmed')));
  return row?.total ?? 0;
}

export async function getHeldTicketsForEvent(
  db: DbOrTx,
  eventId: string,
  now: Date,
): Promise<number> {
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${reservations.tickets}), 0)::int`,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.eventId, eventId),
        isNull(reservations.releasedAt),
        isNull(reservations.consumedAt),
        gt(reservations.expiresAt, now),
      ),
    );
  return row?.total ?? 0;
}

export async function getEventById(deps: EventServiceDeps, id: string): Promise<PublicEvent> {
  if (!isUuid(id)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }
  return deps.db.transaction(async (tx) => {
    const [row] = await tx.select().from(events).where(eq(events.id, id)).limit(1);
    if (!row) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
    }
    const now = await readTxNow(tx, deps.clock);
    const [ticketsSold, ticketsHeld] = await Promise.all([
      getConfirmedTicketsForEvent(tx, id),
      getHeldTicketsForEvent(tx, id, now),
    ]);
    return serializeEvent(row, {
      ticketsSold,
      ticketsHeld,
      now,
      fewLeftThreshold: deps.config.FEW_LEFT_THRESHOLD,
    });
  });
}

async function lockUpcomingEvent(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  id: string,
  clock: Clock,
  startedMessage: string,
): Promise<{ existing: EventRow; now: Date }> {
  // SPEC §10.2: lock event row before reading time and checking mutability
  const [existing] = await tx.select().from(events).where(eq(events.id, id)).for('update');
  if (!existing) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }
  const now = await readTxNow(tx, clock);
  if (!isUpcoming(existing.startsAt, now)) {
    throw new AppError('EVENT_STARTED', ERROR_CODES.EVENT_STARTED, startedMessage);
  }
  return { existing, now };
}

export async function updateEvent(
  deps: EventServiceDeps,
  id: string,
  input: EventBodyInput,
): Promise<PublicEvent> {
  if (!isUuid(id)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }

  try {
    const { updated, now, ticketsSold, ticketsHeld } = await deps.db.transaction(async (tx) => {
      const { now: txNow } = await lockUpcomingEvent(
        tx,
        id,
        deps.clock,
        'Events that have already started cannot be updated.',
      );

      // BR-10: capacity cannot drop below sold + live holds (read inside event row lock)
      const [sold, held] = await Promise.all([
        getConfirmedTicketsForEvent(tx, id),
        getHeldTicketsForEvent(tx, id, txNow),
      ]);
      const committed = sold + held;
      if (input.capacity < committed) {
        throw new AppError(
          'CAPACITY_BELOW_COMMITTED',
          ERROR_CODES.CAPACITY_BELOW_COMMITTED,
          `Event capacity cannot be reduced below ${committed} committed seats.`,
          { committed },
        );
      }

      if (input.isFeatured) {
        await tx
          .update(events)
          .set({ isFeatured: false, updatedAt: txNow })
          .where(and(eq(events.isFeatured, true), ne(events.id, id)));
      }

      const [row] = await tx
        .update(events)
        .set({
          code: input.code,
          name: input.name,
          description: input.description,
          venue: input.venue,
          city: input.city,
          category: input.category,
          startsAt: new Date(input.startsAt),
          pricePaise: input.pricePaise,
          capacity: input.capacity,
          imageUrl: input.imageUrl,
          isFeatured: input.isFeatured,
          updatedAt: txNow,
        })
        .where(eq(events.id, id))
        .returning();

      if (!row) {
        throw new Error('Update returned no event row');
      }

      return { updated: row, now: txNow, ticketsSold: sold, ticketsHeld: held };
    });

    return serializeEvent(updated, {
      ticketsSold,
      ticketsHeld,
      now,
      fewLeftThreshold: deps.config.FEW_LEFT_THRESHOLD,
    });
  } catch (err) {
    if (isPgUniqueViolation(err, 'events_code_idx')) {
      throw new AppError(
        'EVENT_CODE_TAKEN',
        ERROR_CODES.EVENT_CODE_TAKEN,
        `An event with code "${input.code}" already exists.`,
      );
    }
    throw err;
  }
}

export async function addEventSeats(
  deps: EventServiceDeps,
  id: string,
  seats: number,
): Promise<PublicEvent> {
  if (!isUuid(id)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }

  const { updated, now, ticketsSold, ticketsHeld } = await deps.db.transaction(async (tx) => {
    const { existing, now: txNow } = await lockUpcomingEvent(
      tx,
      id,
      deps.clock,
      'Seats cannot be added to an event that has already started.',
    );

    const nextCapacity = existing.capacity + seats;
    if (nextCapacity > 100_000) {
      throw new AppError(
        'VALIDATION_ERROR',
        ERROR_CODES.VALIDATION_ERROR,
        'Total event capacity cannot exceed 100,000 seats.',
        [{ path: 'seats', message: 'Exceeds maximum capacity of 100,000' }],
      );
    }

    const [row] = await tx
      .update(events)
      .set({ capacity: nextCapacity, updatedAt: txNow })
      .where(eq(events.id, id))
      .returning();

    if (!row) {
      throw new Error('Add seats returned no event row');
    }

    const [sold, held] = await Promise.all([
      getConfirmedTicketsForEvent(tx, id),
      getHeldTicketsForEvent(tx, id, txNow),
    ]);
    return { updated: row, now: txNow, ticketsSold: sold, ticketsHeld: held };
  });

  return serializeEvent(updated, {
    ticketsSold,
    ticketsHeld,
    now,
    fewLeftThreshold: deps.config.FEW_LEFT_THRESHOLD,
  });
}

export async function deleteEvent(deps: EventServiceDeps, id: string): Promise<void> {
  if (!isUuid(id)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }

  await deps.db.transaction(async (tx) => {
    const [existing] = await tx.select().from(events).where(eq(events.id, id)).for('update');
    if (!existing) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
    }

    // BR-11: events with any booking history (confirmed or cancelled) cannot be deleted
    const [existingBooking] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.eventId, id))
      .limit(1);
    if (existingBooking) {
      throw new AppError(
        'EVENT_HAS_BOOKINGS',
        ERROR_CODES.EVENT_HAS_BOOKINGS,
        'Events with existing bookings cannot be deleted.',
      );
    }

    // BR-11: block deletion while any reservation is still live; cascade non-live rows
    const txNow = await readTxNow(tx, deps.clock);
    const [liveHold] = await tx
      .select({
        maxExpiresAt: sql<Date | string | null>`max(${reservations.expiresAt})`,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.eventId, id),
          isNull(reservations.releasedAt),
          isNull(reservations.consumedAt),
          gt(reservations.expiresAt, txNow),
        ),
      );
    if (liveHold?.maxExpiresAt) {
      const expiresMs =
        liveHold.maxExpiresAt instanceof Date
          ? liveHold.maxExpiresAt.getTime()
          : Date.parse(liveHold.maxExpiresAt);
      const retryAfterSeconds = Math.max(1, Math.ceil((expiresMs - txNow.getTime()) / 1000));
      throw new AppError(
        'EVENT_HAS_ACTIVE_RESERVATIONS',
        ERROR_CODES.EVENT_HAS_ACTIVE_RESERVATIONS,
        `Event has active checkout reservations. Retry in ${retryAfterSeconds} seconds.`,
        { retryAfterSeconds },
      );
    }

    await tx.delete(events).where(eq(events.id, id));
  });
}

function toContainsIlikePattern(value: string): string {
  // Escape literal LIKE wildcards with '!' (paired with ESCAPE '!')
  const escaped = value.replace(/[!%_]/g, (ch) => `!${ch}`);
  return `%${escaped}%`;
}

function buildEventFilters(query: ListEventsQuery, nowIso: string): SQL | undefined {
  const conditions: SQL[] = [];

  if (query.scope === 'upcoming') {
    conditions.push(sql`${events.startsAt} > ${nowIso}::timestamptz`);
  }
  if (query.q !== undefined) {
    const pattern = toContainsIlikePattern(query.q);
    const matchesQ = or(
      sql`${events.name} ILIKE ${pattern} ESCAPE '!'`,
      sql`${events.venue} ILIKE ${pattern} ESCAPE '!'`,
    );
    if (matchesQ) conditions.push(matchesQ);
  }
  if (query.venue !== undefined) {
    const pattern = toContainsIlikePattern(query.venue);
    conditions.push(sql`${events.venue} ILIKE ${pattern} ESCAPE '!'`);
  }
  if (query.city !== undefined) {
    conditions.push(sql`lower(${events.city}) = lower(${query.city})`);
  }
  if (query.categories !== undefined && query.categories.length > 0) {
    conditions.push(inArray(events.category, query.categories));
  }
  if (query.dateFrom !== undefined) {
    conditions.push(gte(events.startsAt, istDayBounds(query.dateFrom).start));
  }
  if (query.dateTo !== undefined) {
    conditions.push(lt(events.startsAt, istDayBounds(query.dateTo).endExclusive));
  }
  if (query.minPricePaise !== undefined) {
    conditions.push(gte(events.pricePaise, query.minPricePaise));
  }
  if (query.maxPricePaise !== undefined) {
    conditions.push(lte(events.pricePaise, query.maxPricePaise));
  }
  if (query.featured !== undefined) {
    conditions.push(eq(events.isFeatured, query.featured));
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function listEvents(
  deps: EventServiceDeps,
  query: ListEventsQuery,
  callerRole?: 'user' | 'admin',
): Promise<ListEventsResult> {
  if (query.scope === 'all' && callerRole !== 'admin') {
    throw new AppError(
      'FORBIDDEN',
      ERROR_CODES.FORBIDDEN,
      'Admin access is required for scope=all.',
    );
  }

  return deps.db.transaction(async (tx) => {
    const now = await readTxNow(tx, deps.clock);
    const whereClause = buildEventFilters(query, now.toISOString());

    const orderByCols =
      query.sort === 'priceAsc'
        ? [asc(events.pricePaise), asc(events.id)]
        : query.sort === 'priceDesc'
          ? [desc(events.pricePaise), asc(events.id)]
          : [asc(events.startsAt), asc(events.id)];

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(events)
      .where(whereClause);
    const total = countRow?.total ?? 0;

    const confirmedByEvent = tx
      .select({
        eventId: bookings.eventId,
        sold: sql<number>`coalesce(sum(${bookings.tickets}), 0)::int`.as('sold'),
      })
      .from(bookings)
      .where(eq(bookings.status, 'confirmed'))
      .groupBy(bookings.eventId)
      .as('confirmed_by_event');

    const heldByEvent = tx
      .select({
        eventId: reservations.eventId,
        held: sql<number>`coalesce(sum(${reservations.tickets}), 0)::int`.as('held'),
      })
      .from(reservations)
      .where(
        and(
          isNull(reservations.releasedAt),
          isNull(reservations.consumedAt),
          gt(reservations.expiresAt, now),
        ),
      )
      .groupBy(reservations.eventId)
      .as('held_by_event');

    const rows = await tx
      .select({
        event: events,
        sold: sql<number>`coalesce(${confirmedByEvent.sold}, 0)::int`,
        held: sql<number>`coalesce(${heldByEvent.held}, 0)::int`,
      })
      .from(events)
      .leftJoin(confirmedByEvent, eq(events.id, confirmedByEvent.eventId))
      .leftJoin(heldByEvent, eq(events.id, heldByEvent.eventId))
      .where(whereClause)
      .orderBy(...orderByCols)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const items = rows.map(({ event, sold, held }) => {
      const serialized = serializeEvent(event, {
        ticketsSold: sold,
        ticketsHeld: held,
        now,
        fewLeftThreshold: deps.config.FEW_LEFT_THRESHOLD,
      });
      if (query.scope === 'all') {
        return {
          ...serialized,
          ticketsSold: sold,
          ticketsHeld: held,
        };
      }
      return serialized;
    });

    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  });
}

export async function getEventFacets(deps: EventServiceDeps): Promise<EventFacets> {
  return deps.db.transaction(async (tx) => {
    const now = await readTxNow(tx, deps.clock);
    const upcomingFilter = sql`${events.startsAt} > ${now.toISOString()}::timestamptz`;

    const cityRows = await tx
      .select({
        city: sql<string>`min(${events.city})`,
      })
      .from(events)
      .where(upcomingFilter)
      .groupBy(sql`lower(${events.city})`)
      .orderBy(sql`lower(${events.city}) asc`);

    const categoryRows = await tx
      .select({
        value: events.category,
        count: sql<number>`count(*)::int`,
      })
      .from(events)
      .where(upcomingFilter)
      .groupBy(events.category)
      .orderBy(asc(events.category));

    const [priceRow] = await tx
      .select({
        min: sql<number | null>`min(${events.pricePaise})`,
        max: sql<number | null>`max(${events.pricePaise})`,
      })
      .from(events)
      .where(upcomingFilter);

    return {
      cities: cityRows.map((row) => row.city),
      categories: categoryRows,
      priceRangePaise: {
        min: priceRow?.min ?? null,
        max: priceRow?.max ?? null,
      },
    };
  });
}
