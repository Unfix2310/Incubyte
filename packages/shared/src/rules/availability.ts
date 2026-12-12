export function computeSeatsAvailable(
  capacity: number,
  confirmedTickets: number,
  liveHeldTickets = 0,
): number {
  // BR-09: seatsAvailable is derived, never negative
  return Math.max(0, capacity - confirmedTickets - liveHeldTickets);
}

function toEpochMs(value: Date | string): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

export function isUpcoming(startsAt: Date | string, now: Date): boolean {
  // BR-13: upcoming is strictly startsAt > now
  return toEpochMs(startsAt) > now.getTime();
}
