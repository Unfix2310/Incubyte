import { describe, expect, it } from 'vitest';
import { bookingDisplayStatus, canCancel } from '../src/rules/bookings.js';

describe('BR-08: canCancel', () => {
  const now = new Date('2026-10-18T14:30:00.000Z');
  const future = new Date('2026-10-18T15:30:00.000Z');
  const past = new Date('2026-10-18T13:30:00.000Z');

  it('BR-08: canCancel false when cancelled; false when started; true otherwise; boundary at startsAt === now (false)', () => {
    expect(canCancel({ status: 'confirmed', startsAt: future }, now)).toBe(true);
    expect(canCancel({ status: 'cancelled', startsAt: future }, now)).toBe(false);
    expect(canCancel({ status: 'confirmed', startsAt: past }, now)).toBe(false);
    expect(canCancel({ status: 'confirmed', startsAt: now }, now)).toBe(false);
  });
});

describe('BR-14: bookingDisplayStatus', () => {
  const now = new Date('2026-10-18T14:30:00.000Z');
  const future = new Date('2026-10-18T15:30:00.000Z');
  const past = new Date('2026-10-18T13:30:00.000Z');

  it('BR-14: bookingDisplayStatus cancelled/completed/upcoming', () => {
    expect(bookingDisplayStatus({ status: 'cancelled', startsAt: future }, now)).toBe('cancelled');
    expect(bookingDisplayStatus({ status: 'cancelled', startsAt: past }, now)).toBe('cancelled');
    expect(bookingDisplayStatus({ status: 'confirmed', startsAt: past }, now)).toBe('completed');
    expect(bookingDisplayStatus({ status: 'confirmed', startsAt: now }, now)).toBe('completed');
    expect(bookingDisplayStatus({ status: 'confirmed', startsAt: future }, now)).toBe('upcoming');
  });
});
