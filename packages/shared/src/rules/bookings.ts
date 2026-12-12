export type BookingStatus = 'confirmed' | 'cancelled';

export interface BookingRuleInput {
  status: BookingStatus;
  startsAt: Date | string;
}

export function canCancel(_booking: BookingRuleInput, _now: Date): boolean {
  throw new Error('not implemented');
}
