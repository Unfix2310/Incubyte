import { isUpcoming } from './availability.js';

export type BookingStatus = 'confirmed' | 'cancelled';
export type BookingDisplayStatus = 'cancelled' | 'completed' | 'upcoming';

export interface BookingRuleInput {
  status: BookingStatus;
  startsAt: Date | string;
}

export function canCancel(booking: BookingRuleInput, now: Date): boolean {
  // BR-08: only confirmed bookings before event start (strict >) can be cancelled
  return booking.status === 'confirmed' && isUpcoming(booking.startsAt, now);
}

export function bookingDisplayStatus(_booking: BookingRuleInput, _now: Date): BookingDisplayStatus {
  throw new Error('not implemented');
}
