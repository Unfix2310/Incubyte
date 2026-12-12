import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors.js';
import { normalizeEventCode } from '../src/rules/eventCode.js';

describe('BR-01: normalizeEventCode', () => {
  it('BR-01: normalizeEventCode trims and uppercases', () => {
    expect(normalizeEventCode('  tc-ahm-1018  ')).toBe('TC-AHM-1018');
    expect(normalizeEventCode('abc')).toBe('ABC');
  });

  it.each([
    ['spaces inside', 'TC 101'],
    ['underscore', 'TC_101'],
    ['too short (<3)', 'ab'],
    ['too long (>30)', 'A'.repeat(31)],
    ['leading hyphen', '-ABC'],
    ['empty', '   '],
  ])('BR-01: rejects code with %s', (_label, input) => {
    expect(() => normalizeEventCode(input)).toThrow(AppError);
    try {
      normalizeEventCode(input);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('VALIDATION_ERROR');
      expect((error as AppError).status).toBe(400);
    }
  });
});
