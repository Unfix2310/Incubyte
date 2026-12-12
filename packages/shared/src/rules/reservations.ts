export type ReservationStatus = 'active' | 'expired' | 'released' | 'consumed';

export interface ReservationRuleInput {
  expiresAt: Date | string;
  releasedAt: Date | string | null;
  consumedAt: Date | string | null;
}

export function deriveReservationStatus(
  _input: ReservationRuleInput,
  _now: Date,
): ReservationStatus {
  throw new Error('not implemented');
}

export function computeReservationExpiry(_now: Date, _startsAt: Date, _ttlSeconds: number): Date {
  throw new Error('not implemented');
}
