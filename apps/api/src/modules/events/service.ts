import type { EventAvailability, EventBodyInput, EventCategory } from '@ticketcraft/shared';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';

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

export interface EventServiceDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export async function createEvent(
  _deps: EventServiceDeps,
  _input: EventBodyInput,
): Promise<PublicEvent> {
  throw new Error('not implemented');
}
