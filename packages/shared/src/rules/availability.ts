export function computeSeatsAvailable(
  capacity: number,
  confirmedTickets: number,
  liveHeldTickets = 0,
): number {
  // BR-09: seatsAvailable is derived, never negative
  return Math.max(0, capacity - confirmedTickets - liveHeldTickets);
}

export const FEW_LEFT_THRESHOLD = 20;

export type EventAvailability = 'started' | 'coming_soon' | 'sold_out' | 'few_left' | 'available';

export interface EventAvailabilityInput {
  capacity: number;
  seatsAvailable: number;
  startsAt: Date | string;
}

export function eventAvailability(
  _event: EventAvailabilityInput,
  _now: Date,
  _fewLeftThreshold = FEW_LEFT_THRESHOLD,
): EventAvailability {
  throw new Error('not implemented');
}

export function isEventBookable(_availability: EventAvailability): boolean {
  throw new Error('not implemented');
}

function toEpochMs(value: Date | string): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

export function isUpcoming(startsAt: Date | string, now: Date): boolean {
  // BR-13: upcoming is strictly startsAt > now
  return toEpochMs(startsAt) > now.getTime();
}
