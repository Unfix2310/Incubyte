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

  it('BR-04: availability error wins over ticket-limit error', () => {
    // 5 seats available, maxTickets 10, request 12 -> INSUFFICIENT_SEATS (not TICKET_LIMIT_EXCEEDED)
    expect(() => validateTicketCount(12, { seatsAvailable: 5, maxTickets: 10 })).toThrow(AppError);
    try {
      validateTicketCount(12, { seatsAvailable: 5, maxTickets: 10 });
    } catch (error) {
      expect((error as AppError).code).toBe('INSUFFICIENT_SEATS');
      expect((error as AppError).status).toBe(409);
      expect((error as AppError).details).toEqual({ available: 5 });
    }

    // 25 seats available, maxTickets 10, request 12 -> TICKET_LIMIT_EXCEEDED
    try {
      validateTicketCount(12, { seatsAvailable: 25, maxTickets: 10 });
      expect.unreachable('should have thrown TICKET_LIMIT_EXCEEDED');
    } catch (error) {
      expect((error as AppError).code).toBe('TICKET_LIMIT_EXCEEDED');
      expect((error as AppError).status).toBe(409);
      expect((error as AppError).details).toEqual({ max: 10 });
    }
  });
});
