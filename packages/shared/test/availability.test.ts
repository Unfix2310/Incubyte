import { describe, expect, it } from 'vitest';
import { computeSeatsAvailable, isUpcoming } from '../src/rules/availability.js';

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
