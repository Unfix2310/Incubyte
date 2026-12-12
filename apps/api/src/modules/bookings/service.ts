import type { BookingDisplayStatus, BookingStatus, EventCategory } from '@ticketcraft/shared';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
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

export async function bookEvent(
  _deps: BookingServiceDeps,
  _userId: string,
  _eventId: string,
  _tickets: number,
): Promise<PublicBooking> {
  throw new Error('not implemented');
}
