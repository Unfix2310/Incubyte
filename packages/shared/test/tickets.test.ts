import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors.js';
import { validateTicketCount } from '../src/rules/tickets.js';

describe('BR-04: validateTicketCount', () => {
  it.each([0, -1, 2.5, '2', null, Number.NaN])(
    'BR-04: validateTicketCount rejects %p',
    (invalid) => {
      expect(() => validateTicketCount(invalid, { seatsAvailable: 50 })).toThrow(AppError);
      try {
        validateTicketCount(invalid, { seatsAvailable: 50 });
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('VALIDATION_ERROR');
        expect((error as AppError).status).toBe(400);
      }
    },
  );

  it('BR-04: accepts 1..available with no max; 1..min(available,max) with one', () => {
    expect(validateTicketCount(1, { seatsAvailable: 25 })).toBe(1);
    expect(validateTicketCount(25, { seatsAvailable: 25 })).toBe(25);
    expect(validateTicketCount(10, { seatsAvailable: 25, maxTickets: 10 })).toBe(10);
    expect(validateTicketCount(5, { seatsAvailable: 5, maxTickets: 10 })).toBe(5);
  });
});
