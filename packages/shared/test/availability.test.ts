import { describe, expect, it } from 'vitest';
import {
  computeSeatsAvailable,
  eventAvailability,
  isEventBookable,
  isUpcoming,
} from '../src/rules/availability.js';

describe('BR-09: computeSeatsAvailable', () => {
  it('BR-09: computeSeatsAvailable subtracts sold and live holds; never negative', () => {
    expect(computeSeatsAvailable(100, 30)).toBe(70);
    expect(computeSeatsAvailable(100, 30, 15)).toBe(55);
    expect(computeSeatsAvailable(100, 100, 0)).toBe(0);
    expect(computeSeatsAvailable(10, 8, 5)).toBe(0);
    expect(computeSeatsAvailable(0, 0, 0)).toBe(0);
  });
});

describe('BR-13: isUpcoming', () => {
  it('BR-13: isUpcoming strict >', () => {
    const now = new Date('2026-10-18T14:30:00.000Z');
    expect(isUpcoming(new Date('2026-10-18T14:30:00.001Z'), now)).toBe(true);
    expect(isUpcoming('2026-10-18T14:30:01.000Z', now)).toBe(true);
    expect(isUpcoming(new Date('2026-10-18T14:30:00.000Z'), now)).toBe(false);
    expect(isUpcoming(new Date('2026-10-18T14:29:59.999Z'), now)).toBe(false);
  });
});

describe('BR-14: eventAvailability', () => {
  const now = new Date('2026-10-18T14:30:00.000Z');
  const future = new Date('2026-10-18T15:30:00.000Z');
  const past = new Date('2026-10-18T13:30:00.000Z');

  it('BR-14: eventAvailability returns started/coming_soon/sold_out/few_left/available with boundary at startsAt === now (started)', () => {
    expect(eventAvailability({ capacity: 100, seatsAvailable: 50, startsAt: past }, now)).toBe(
      'started',
    );
    expect(eventAvailability({ capacity: 100, seatsAvailable: 50, startsAt: now }, now)).toBe(
      'started',
    );
    expect(eventAvailability({ capacity: 0, seatsAvailable: 0, startsAt: future }, now)).toBe(
      'coming_soon',
    );
    expect(eventAvailability({ capacity: 100, seatsAvailable: 0, startsAt: future }, now)).toBe(
      'sold_out',
    );
    expect(eventAvailability({ capacity: 100, seatsAvailable: 5, startsAt: future }, now)).toBe(
      'few_left',
    );
    expect(eventAvailability({ capacity: 100, seatsAvailable: 21, startsAt: future }, now)).toBe(
      'available',
    );

    expect(isEventBookable('available')).toBe(true);
    expect(isEventBookable('few_left')).toBe(true);
    expect(isEventBookable('sold_out')).toBe(false);
    expect(isEventBookable('coming_soon')).toBe(false);
    expect(isEventBookable('started')).toBe(false);
  });

  it('BR-14: few_left threshold is inclusive at 20', () => {
    expect(eventAvailability({ capacity: 100, seatsAvailable: 20, startsAt: future }, now)).toBe(
      'few_left',
    );
    expect(eventAvailability({ capacity: 100, seatsAvailable: 21, startsAt: future }, now)).toBe(
      'available',
    );
  });
});
