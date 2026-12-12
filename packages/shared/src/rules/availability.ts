export function computeSeatsAvailable(
  capacity: number,
  confirmedTickets: number,
  liveHeldTickets = 0,
): number {
  // BR-09: seatsAvailable is derived, never negative
  return Math.max(0, capacity - confirmedTickets - liveHeldTickets);
}

export function isUpcoming(_startsAt: Date | string, _now: Date): boolean {
  throw new Error('not implemented');
}
