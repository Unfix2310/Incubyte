import {
  AppError,
  bookingDisplayStatus,
  canCancel,
  computeSeatsAvailable,
  computeTotal,
  ERROR_CODES,
  isUpcoming,
  validateTicketCount,
  type BookingDisplayStatus,
  type BookingStatus,
  type EventCategory,
  type MyBookingsQueryInput,
} from '@ticketcraft/shared';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { isPgUniqueViolation } from '../../db/errors.js';
import { bookings, events, type BookingRow, type EventRow } from '../../db/schema.js';
import { isUuid } from '../../http/validate.js';
import { getConfirmedTicketsForEvent, getHeldTicketsForEvent } from '../events/service.js';
import { releaseCallerHoldForEvent } from '../reservations/service.js';
import type { BookingRefGenerator } from './reference.js';

export interface PublicBookingEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  imageUrl: string | null;
}

export interface PublicBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  displayStatus: BookingDisplayStatus;
  tickets: number;
  unitPricePaise: number;
  totalPaise: number;
  bookedAt: string;
  cancelledAt: string | null;
  canCancel: boolean;
  event: PublicBookingEvent;
}

export interface BookingServiceDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  generateBookingRef: BookingRefGenerator;
}

export function serializeBooking(row: BookingRow, event: EventRow, now: Date): PublicBooking {
  const ruleInput = { status: row.status, startsAt: event.startsAt };
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    displayStatus: bookingDisplayStatus(ruleInput, now),
    tickets: row.tickets,
    unitPricePaise: row.unitPricePaise,
    totalPaise: row.totalPaise,
    bookedAt: row.bookedAt.toISOString(),
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    canCancel: canCancel(ruleInput, now),
    event: {
      id: event.id,
      code: event.code,
      name: event.name,
      venue: event.venue,
      city: event.city,
      category: event.category,
      startsAt: event.startsAt.toISOString(),
      imageUrl: event.imageUrl,
    },
  };
}

const MAX_REF_RETRIES = 5;

export async function insertConfirmedBooking(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  params: {
    userId: string;
    event: EventRow;
    tickets: number;
    unitPricePaise: number;
    now: Date;
    generateBookingRef: BookingRefGenerator;
    reservationId?: string;
  },
): Promise<BookingRow> {
  const totalPaise = computeTotal(params.unitPricePaise, params.tickets);

  for (let attempt = 0; attempt < MAX_REF_RETRIES; attempt += 1) {
    const reference = params.generateBookingRef();
    try {
      // Savepoint ensures a reference collision does not abort the outer transaction
      const row = await tx.transaction(async (sp) => {
        const [inserted] = await sp
          .insert(bookings)
          .values({
            reference,
            userId: params.userId,
            eventId: params.event.id,
            reservationId: params.reservationId ?? null,
            tickets: params.tickets,
            unitPricePaise: params.unitPricePaise,
            totalPaise,
            status: 'confirmed',
            bookedAt: params.now,
            cancelledAt: null,
          })
          .returning();
        return inserted;
      });
      if (!row) {
        throw new Error('Booking insert returned no row');
      }
      return row;
    } catch (err) {
      if (isPgUniqueViolation(err, 'bookings_reference_idx') && attempt < MAX_REF_RETRIES - 1) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Exhausted booking reference retries');
}

export async function bookEvent(
  deps: BookingServiceDeps,
  userId: string,
  eventId: string,
  tickets: number,
): Promise<PublicBooking> {
  if (!isUuid(eventId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }

  const { booking, event, now } = await deps.db.transaction(async (tx) => {
    // SPEC §10.2: lock event row before reading clock and computing seatsAvailable
    const [eventRow] = await tx.select().from(events).where(eq(events.id, eventId)).for('update');
    if (!eventRow) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
    }

    const txNow = await readTxNow(tx, deps.clock);
    if (!isUpcoming(eventRow.startsAt, txNow)) {
      throw new AppError(
        'EVENT_STARTED',
        ERROR_CODES.EVENT_STARTED,
        'Cannot book tickets for an event that has already started.',
      );
    }

    // SPEC §10.3: direct /book supersedes caller's live hold on this event inside the event lock
    await releaseCallerHoldForEvent(tx, userId, eventId, txNow);

    const [confirmedTickets, heldTickets] = await Promise.all([
      getConfirmedTicketsForEvent(tx, eventId),
      getHeldTicketsForEvent(tx, eventId, txNow),
    ]);
    const seatsAvailable = computeSeatsAvailable(eventRow.capacity, confirmedTickets, heldTickets);
    validateTicketCount(tickets, { seatsAvailable });

    const created = await insertConfirmedBooking(tx, {
      userId,
      event: eventRow,
      tickets,
      unitPricePaise: eventRow.pricePaise,
      now: txNow,
      generateBookingRef: deps.generateBookingRef,
    });

    return { booking: created, event: eventRow, now: txNow };
  });

  return serializeBooking(booking, event, now);
}

export interface MyBookingsResult {
  items: PublicBooking[];
  page: number;
  pageSize: number;
  total: number;
  counts: {
    upcoming: number;
    past: number;
    cancelled: number;
  };
}

export async function listMyBookings(
  deps: Omit<BookingServiceDeps, 'generateBookingRef'>,
  userId: string,
  query: MyBookingsQueryInput,
): Promise<MyBookingsResult> {
  const now = deps.clock.now();
  const nowIso = now.toISOString();

  const [countsRow] = await deps.db
    .select({
      upcoming: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'confirmed' AND ${events.startsAt} > ${nowIso}::timestamptz)::int`,
      past: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'confirmed' AND ${events.startsAt} <= ${nowIso}::timestamptz)::int`,
      cancelled: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'cancelled')::int`,
    })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(eq(bookings.userId, userId));

  const counts = {
    upcoming: countsRow?.upcoming ?? 0,
    past: countsRow?.past ?? 0,
    cancelled: countsRow?.cancelled ?? 0,
  };

  const viewWhere =
    query.view === 'upcoming'
      ? and(eq(bookings.userId, userId), eq(bookings.status, 'confirmed'), gt(events.startsAt, now))
      : query.view === 'past'
        ? and(
            eq(bookings.userId, userId),
            eq(bookings.status, 'confirmed'),
            lte(events.startsAt, now),
          )
        : and(eq(bookings.userId, userId), eq(bookings.status, 'cancelled'));

  const orderBy =
    query.view === 'upcoming'
      ? [asc(events.startsAt), desc(bookings.bookedAt), asc(bookings.id)]
      : query.view === 'past'
        ? [desc(events.startsAt), desc(bookings.bookedAt), asc(bookings.id)]
        : [desc(bookings.cancelledAt), desc(bookings.bookedAt), asc(bookings.id)];

  const rows = await deps.db
    .select({ booking: bookings, event: events })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(viewWhere)
    .orderBy(...orderBy)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  return {
    items: rows.map((row) => serializeBooking(row.booking, row.event, now)),
    page: query.page,
    pageSize: query.pageSize,
    total: counts[query.view],
    counts,
  };
}

export async function getBookingById(
  deps: Omit<BookingServiceDeps, 'generateBookingRef'>,
  userId: string,
  bookingId: string,
): Promise<PublicBooking> {
  if (!isUuid(bookingId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Booking not found.');
  }

  const [row] = await deps.db
    .select({ booking: bookings, event: events })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Booking not found.');
  }

  return serializeBooking(row.booking, row.event, deps.clock.now());
}

export async function cancelBooking(
  deps: Omit<BookingServiceDeps, 'generateBookingRef'>,
  userId: string,
  bookingId: string,
): Promise<PublicBooking> {
  if (!isUuid(bookingId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Booking not found.');
  }

  const { updated, event, now } = await deps.db.transaction(async (tx) => {
    const [lookup] = await tx
      .select({ id: bookings.id, userId: bookings.userId, eventId: bookings.eventId })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!lookup || lookup.userId !== userId) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Booking not found.');
    }

    // SPEC §10.2: lock events row before booking row
    const [eventRow] = await tx
      .select()
      .from(events)
      .where(eq(events.id, lookup.eventId))
      .for('update');
    if (!eventRow) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
    }

    const [bookingRow] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)))
      .for('update');

    if (!bookingRow) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Booking not found.');
    }

    if (bookingRow.status === 'cancelled') {
      throw new AppError(
        'ALREADY_CANCELLED',
        ERROR_CODES.ALREADY_CANCELLED,
        'This booking has already been cancelled.',
      );
    }

    const txNow = await readTxNow(tx, deps.clock);
    if (!isUpcoming(eventRow.startsAt, txNow)) {
      throw new AppError(
        'CANCEL_WINDOW_CLOSED',
        ERROR_CODES.CANCEL_WINDOW_CLOSED,
        'Bookings cannot be cancelled after the event has started.',
      );
    }

    const [cancelled] = await tx
      .update(bookings)
      .set({ status: 'cancelled', cancelledAt: txNow })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'confirmed')))
      .returning();

    if (!cancelled) {
      throw new AppError(
        'ALREADY_CANCELLED',
        ERROR_CODES.ALREADY_CANCELLED,
        'This booking has already been cancelled.',
      );
    }

    return { updated: cancelled, event: eventRow, now: txNow };
  });

  return serializeBooking(updated, event, now);
}
