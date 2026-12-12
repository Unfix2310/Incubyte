import { describe, expect, it } from 'vitest';
import { computeSeatsAvailable } from '../src/rules/availability.js';

describe('BR-09: computeSeatsAvailable', () => {
  it('BR-09: computeSeatsAvailable subtracts sold and live holds; never negative', () => {
    expect(computeSeatsAvailable(100, 30)).toBe(70);
    expect(computeSeatsAvailable(100, 30, 15)).toBe(55);
    expect(computeSeatsAvailable(100, 100, 0)).toBe(0);
    expect(computeSeatsAvailable(10, 8, 5)).toBe(0);
    expect(computeSeatsAvailable(0, 0, 0)).toBe(0);
  });
});
