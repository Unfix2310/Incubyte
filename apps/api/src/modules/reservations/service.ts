import type { EventCategory, ReservationStatus } from '@ticketcraft/shared';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';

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

export async function createReservation(
  _deps: ReservationServiceDeps,
  _userId: string,
  _eventId: string,
  _tickets: number,
): Promise<PublicReservation> {
  throw new Error('not implemented');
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
