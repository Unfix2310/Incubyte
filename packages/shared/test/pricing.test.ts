import { describe, expect, it } from 'vitest';
import { computeTotal } from '../src/rules/pricing.js';

describe('BR-06: computeTotal', () => {
  it('BR-06: computeTotal multiplies unit price by tickets', () => {
    expect(computeTotal(149_900, 2)).toBe(299_800);
    expect(computeTotal(500, 1)).toBe(500);
  });

  it('BR-06: total at max price × max capacity is an exact safe integer', () => {
    const total = computeTotal(10_000_000, 100_000);
    expect(total).toBe(1_000_000_000_000);
    expect(Number.isSafeInteger(total)).toBe(true);
  });
});
