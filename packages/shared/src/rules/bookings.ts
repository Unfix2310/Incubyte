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

export function bookingDisplayStatus(booking: BookingRuleInput, now: Date): BookingDisplayStatus {
  // BR-14: cancelled wins over completed/upcoming
  if (booking.status === 'cancelled') {
    return 'cancelled';
  }
  return isUpcoming(booking.startsAt, now) ? 'upcoming' : 'completed';
}
