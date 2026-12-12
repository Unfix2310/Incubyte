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
  event: EventAvailabilityInput,
  now: Date,
  fewLeftThreshold = FEW_LEFT_THRESHOLD,
): EventAvailability {
  // BR-14: startsAt <= now is started; capacity 0 is coming_soon
  if (toEpochMs(event.startsAt) <= now.getTime()) {
    return 'started';
  }
  if (event.capacity === 0) {
    return 'coming_soon';
  }
  if (event.seatsAvailable <= 0) {
    return 'sold_out';
  }
  if (event.seatsAvailable <= fewLeftThreshold) {
    return 'few_left';
  }
  return 'available';
}

export function isEventBookable(availability: EventAvailability): boolean {
  return availability === 'available' || availability === 'few_left';
}

function toEpochMs(value: Date | string): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

export function isUpcoming(startsAt: Date | string, now: Date): boolean {
  // BR-13: upcoming is strictly startsAt > now
  return toEpochMs(startsAt) > now.getTime();
}
