export type ReservationStatus = 'active' | 'expired' | 'released' | 'consumed';

export interface ReservationRuleInput {
  expiresAt: Date | string;
  releasedAt: Date | string | null;
  consumedAt: Date | string | null;
}

function toEpochMs(value: Date | string): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

export function deriveReservationStatus(input: ReservationRuleInput, now: Date): ReservationStatus {
  // SPEC §10.3: consumed -> released -> strict expiry (expiresAt <= now) -> active
  if (input.consumedAt !== null) {
    return 'consumed';
  }
  if (input.releasedAt !== null) {
    return 'released';
  }
  if (toEpochMs(input.expiresAt) <= now.getTime()) {
    return 'expired';
  }
  return 'active';
}

export function computeReservationExpiry(now: Date, startsAt: Date, ttlSeconds: number): Date {
  const maxExpiryMs = now.getTime() + ttlSeconds * 1000;
  return new Date(Math.min(maxExpiryMs, startsAt.getTime()));
}
