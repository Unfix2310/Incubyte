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
import { eq } from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { isPgUniqueViolation } from '../../db/errors.js';
import { bookings, events, type BookingRow, type EventRow } from '../../db/schema.js';
import { isUuid } from '../../http/validate.js';
import { getConfirmedTicketsForEvent } from '../events/service.js';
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

    const confirmedTickets = await getConfirmedTicketsForEvent(tx, eventId);
    const seatsAvailable = computeSeatsAvailable(eventRow.capacity, confirmedTickets, 0);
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
  _deps: Omit<BookingServiceDeps, 'generateBookingRef'>,
  _userId: string,
  _query: MyBookingsQueryInput,
): Promise<MyBookingsResult> {
  throw new Error('not implemented');
}

export async function getBookingById(
  _deps: Omit<BookingServiceDeps, 'generateBookingRef'>,
  _userId: string,
  _bookingId: string,
): Promise<PublicBooking> {
  throw new Error('not implemented');
}
