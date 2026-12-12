import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors.js';
import { rupeesToPaise } from '../src/money/paise.js';

describe('D8: rupeesToPaise', () => {
  it('D8: rupeesToPaise parses "1,499", "1499.50", rejects "-1", "abc", "1.234"', () => {
    expect(rupeesToPaise('1,499')).toBe(149_900);
    expect(rupeesToPaise(' 1499.50 ')).toBe(149_950);
    expect(rupeesToPaise('19.99')).toBe(1_999);
    expect(rupeesToPaise('500.5')).toBe(50_050);

    for (const invalid of ['-1', 'abc', '1.234', '', '12.', '.50']) {
      expect(() => rupeesToPaise(invalid)).toThrow(AppError);
    }
  });

  it('D8: paise limits (1..10_000_000)', () => {
    expect(rupeesToPaise('0.01')).toBe(1);
    expect(rupeesToPaise('100,000')).toBe(10_000_000);

    for (const outOfRange of ['0', '0.00', '100000.01']) {
      expect(() => rupeesToPaise(outOfRange)).toThrow(AppError);
    }
  });
});
