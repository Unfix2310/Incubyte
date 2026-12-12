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
import { and, eq, gt, isNull } from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import {
  events,
  reservations,
  users,
  type EventRow,
  type ReservationRow,
} from '../../db/schema.js';
import { isUuid } from '../../http/validate.js';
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
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update');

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

    // SPEC §10.3 step 4: release caller's own live hold on this event; rolls back on later error
    await tx
      .update(reservations)
      .set({ releasedAt: txNow })
      .where(
        and(
          eq(reservations.userId, userId),
          eq(reservations.eventId, eventId),
          isNull(reservations.releasedAt),
          isNull(reservations.consumedAt),
          gt(reservations.expiresAt, txNow),
        ),
      );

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
  _deps: ReservationServiceDeps,
  _userId: string,
  _reservationId: string,
): Promise<PublicReservation> {
  throw new Error('not implemented');
}

export async function releaseReservation(
  _deps: ReservationServiceDeps,
  _userId: string,
  _reservationId: string,
): Promise<void> {
  throw new Error('not implemented');
}
