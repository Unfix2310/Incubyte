import {
  AppError,
  computeReservationExpiry,
  computeSeatsAvailable,
  computeTotal,
  deriveReservationStatus,
  ERROR_CODES,
  isUpcoming,
  validateTicketCount,
  type EventCategory,
  type ReservationStatus,
} from '@ticketcraft/shared';
import { and, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import {
  events,
  reservations,
  bookings,
  users,
  type EventRow,
  type ReservationRow,
} from '../../db/schema.js';
import { isUuid } from '../../http/validate.js';
import type { BookingRefGenerator } from '../bookings/reference.js';
import {
  insertConfirmedBooking,
  serializeBooking,
  type PublicBooking,
} from '../bookings/service.js';
import { getConfirmedTicketsForEvent, getHeldTicketsForEvent } from '../events/service.js';

export interface PublicReservationEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  imageUrl: string | null;
}

export interface PublicReservation {
  id: string;
  eventId: string;
  tickets: number;
  unitPricePaise: number;
  totalPaise: number;
  createdAt: string;
  expiresAt: string;
  serverNow: string;
  status: ReservationStatus;
  bookingId: string | null;
  event: PublicReservationEvent;
}

export interface ReservationServiceDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export interface ConfirmReservationDeps extends ReservationServiceDeps {
  generateBookingRef: BookingRefGenerator;
}

export interface ConfirmReservationResult {
  statusCode: 200 | 201;
  booking: PublicBooking;
}

export function serializeReservation(
  row: ReservationRow,
  event: EventRow,
  now: Date,
  bookingId: string | null,
): PublicReservation {
  return {
    id: row.id,
    eventId: row.eventId,
    tickets: row.tickets,
    unitPricePaise: row.unitPricePaise,
    totalPaise: computeTotal(row.unitPricePaise, row.tickets),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    serverNow: now.toISOString(),
    status: deriveReservationStatus(row, now),
    bookingId,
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

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

export async function releaseCallerHoldForEvent(
  tx: Tx,
  userId: string,
  eventId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(reservations)
    .set({ releasedAt: now })
    .where(
      and(
        eq(reservations.userId, userId),
        eq(reservations.eventId, eventId),
        isNull(reservations.releasedAt),
        isNull(reservations.consumedAt),
        gt(reservations.expiresAt, now),
      ),
    );
}

const ROLLING_CREATE_WINDOW_MS = 10 * 60 * 1000;

function toEpochMs(value: Date | string): number {
  return value instanceof Date ? value.getTime() : Date.parse(value);
}

async function enforceReservationQuotas(
  tx: Tx,
  userId: string,
  targetEventId: string,
  txNow: Date,
  config: AppConfig,
): Promise<void> {
  // SPEC §10.4 (D11): count live holds on other events (caller's hold on targetEventId is replaced)
  const [liveOther] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      oldestExpiresAt: sql<Date | string | null>`min(${reservations.expiresAt})`,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.userId, userId),
        ne(reservations.eventId, targetEventId),
        isNull(reservations.releasedAt),
        isNull(reservations.consumedAt),
        gt(reservations.expiresAt, txNow),
      ),
    );

  if ((liveOther?.count ?? 0) >= config.MAX_LIVE_HOLDS_PER_USER && liveOther?.oldestExpiresAt) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((toEpochMs(liveOther.oldestExpiresAt) - txNow.getTime()) / 1000),
    );
    throw new AppError(
      'RATE_LIMITED',
      ERROR_CODES.RATE_LIMITED,
      `You already have ${config.MAX_LIVE_HOLDS_PER_USER} active ticket holds. Try again in ${retryAfterSeconds} seconds.`,
      { retryAfterSeconds },
    );
  }

  // Rolling 10-minute creation frequency quota (includes replaced, released, expired holds)
  const windowCutoff = new Date(txNow.getTime() - ROLLING_CREATE_WINDOW_MS);
  const [recentCreates] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      oldestCreatedAt: sql<Date | string | null>`min(${reservations.createdAt})`,
    })
    .from(reservations)
    .where(and(eq(reservations.userId, userId), gt(reservations.createdAt, windowCutoff)));

  if (
    (recentCreates?.count ?? 0) >= config.RESERVATION_CREATES_PER_10_MIN &&
    recentCreates?.oldestCreatedAt
  ) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (toEpochMs(recentCreates.oldestCreatedAt) + ROLLING_CREATE_WINDOW_MS - txNow.getTime()) /
          1000,
      ),
    );
    throw new AppError(
      'RATE_LIMITED',
      ERROR_CODES.RATE_LIMITED,
      `Too many reservations created recently. Try again in ${retryAfterSeconds} seconds.`,
      { retryAfterSeconds },
    );
  }
}

export async function createReservation(
  deps: ReservationServiceDeps,
  userId: string,
  eventId: string,
  tickets: number,
): Promise<PublicReservation> {
  if (!isUuid(eventId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
  }

  const { reservation, event, now } = await deps.db.transaction(async (tx) => {
    // SPEC §10.2: lock user row (FOR NO KEY UPDATE) before event row (FOR UPDATE)
    const [userRow] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .for('no key update');

    const [eventRow] = await tx.select().from(events).where(eq(events.id, eventId)).for('update');
    if (!eventRow) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Event not found.');
    }

    const txNow = await readTxNow(tx, deps.clock);
    if (!isUpcoming(eventRow.startsAt, txNow)) {
      throw new AppError(
        'EVENT_STARTED',
        ERROR_CODES.EVENT_STARTED,
        'Cannot reserve tickets for an event that has already started.',
      );
    }

    if (userRow?.role !== 'admin') {
      await enforceReservationQuotas(tx, userId, eventId, txNow, deps.config);
    }

    // SPEC §10.3 step 4: release caller's own live hold on this event; rolls back on later error
    await releaseCallerHoldForEvent(tx, userId, eventId, txNow);

    const [confirmedTickets, heldTickets] = await Promise.all([
      getConfirmedTicketsForEvent(tx, eventId),
      getHeldTicketsForEvent(tx, eventId, txNow),
    ]);
    const seatsAvailable = computeSeatsAvailable(eventRow.capacity, confirmedTickets, heldTickets);

    validateTicketCount(tickets, {
      seatsAvailable,
      maxTickets: deps.config.MAX_TICKETS_PER_RESERVATION,
    });

    const expiresAt = computeReservationExpiry(
      txNow,
      eventRow.startsAt,
      deps.config.RESERVATION_TTL_SECONDS,
    );

    const [inserted] = await tx
      .insert(reservations)
      .values({
        userId,
        eventId,
        tickets,
        unitPricePaise: eventRow.pricePaise,
        createdAt: txNow,
        expiresAt,
        releasedAt: null,
        consumedAt: null,
      })
      .returning();

    if (!inserted) {
      throw new Error('Reservation insert returned no row');
    }

    return { reservation: inserted, event: eventRow, now: txNow };
  });

  return serializeReservation(reservation, event, now, null);
}

export async function getReservationById(
  deps: ReservationServiceDeps,
  userId: string,
  reservationId: string,
): Promise<PublicReservation> {
  if (!isUuid(reservationId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
  }

  return deps.db.transaction(async (tx) => {
    const now = await readTxNow(tx, deps.clock);
    const [row] = await tx
      .select({
        reservation: reservations,
        event: events,
        bookingId: bookings.id,
      })
      .from(reservations)
      .innerJoin(events, eq(reservations.eventId, events.id))
      .leftJoin(bookings, eq(bookings.reservationId, reservations.id))
      .where(and(eq(reservations.id, reservationId), eq(reservations.userId, userId)))
      .limit(1);

    if (!row) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    return serializeReservation(row.reservation, row.event, now, row.bookingId);
  });
}

export async function releaseReservation(
  deps: ReservationServiceDeps,
  userId: string,
  reservationId: string,
): Promise<void> {
  if (!isUuid(reservationId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
  }

  await deps.db.transaction(async (tx) => {
    const [meta] = await tx
      .select({ id: reservations.id, userId: reservations.userId, eventId: reservations.eventId })
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!meta || meta.userId !== userId) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    // SPEC §10.2: lock event before locking reservation row
    await tx.select().from(events).where(eq(events.id, meta.eventId)).for('update');
    const [row] = await tx
      .select()
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.userId, userId)))
      .for('update');

    if (!row) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    if (row.consumedAt !== null) {
      throw new AppError(
        'RESERVATION_CONSUMED',
        ERROR_CODES.RESERVATION_CONSUMED,
        'Reservation has already been confirmed into a booking.',
      );
    }

    const txNow = await readTxNow(tx, deps.clock);
    if (row.releasedAt === null && row.expiresAt.getTime() > txNow.getTime()) {
      await tx.update(reservations).set({ releasedAt: txNow }).where(eq(reservations.id, row.id));
    }
  });
}

export async function confirmReservation(
  deps: ConfirmReservationDeps,
  userId: string,
  reservationId: string,
): Promise<ConfirmReservationResult> {
  if (!isUuid(reservationId)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
  }

  return deps.db.transaction(async (tx) => {
    const [meta] = await tx
      .select({ id: reservations.id, userId: reservations.userId, eventId: reservations.eventId })
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .limit(1);

    if (!meta || meta.userId !== userId) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    // SPEC §10.2 & §10.3: lock event row first, then reservation FOR UPDATE, then read clock
    const [eventRow] = await tx
      .select()
      .from(events)
      .where(eq(events.id, meta.eventId))
      .for('update');
    if (!eventRow) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    const [row] = await tx
      .select()
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.userId, userId)))
      .for('update');
    if (!row) {
      throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Reservation not found.');
    }

    const txNow = await readTxNow(tx, deps.clock);

    if (row.consumedAt !== null) {
      const [existingBooking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.reservationId, row.id))
        .limit(1);
      if (!existingBooking) {
        throw new Error('Consumed reservation missing linked booking');
      }
      return {
        statusCode: 200,
        booking: serializeBooking(existingBooking, eventRow, txNow),
      };
    }

    if (row.releasedAt !== null) {
      throw new AppError(
        'RESERVATION_RELEASED',
        ERROR_CODES.RESERVATION_RELEASED,
        'Reservation was released or replaced by a newer hold.',
      );
    }

    if (row.expiresAt.getTime() <= txNow.getTime()) {
      throw new AppError(
        'RESERVATION_EXPIRED',
        ERROR_CODES.RESERVATION_EXPIRED,
        'Your reservation has expired.',
      );
    }

    if (!isUpcoming(eventRow.startsAt, txNow)) {
      throw new AppError(
        'EVENT_STARTED',
        ERROR_CODES.EVENT_STARTED,
        'Cannot confirm a booking for an event that has already started.',
      );
    }

    await tx.update(reservations).set({ consumedAt: txNow }).where(eq(reservations.id, row.id));

    const createdBooking = await insertConfirmedBooking(tx, {
      userId,
      event: eventRow,
      tickets: row.tickets,
      unitPricePaise: row.unitPricePaise,
      now: txNow,
      generateBookingRef: deps.generateBookingRef,
      reservationId: row.id,
    });

    return {
      statusCode: 201,
      booking: serializeBooking(createdBooking, eventRow, txNow),
    };
  });
}
