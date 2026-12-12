import { AppError, ERROR_CODES } from '../errors.js';

export interface ValidateTicketOptions {
  seatsAvailable: number;
  maxTickets?: number;
}

export function validateTicketCount(tickets: unknown, _options: ValidateTicketOptions): number {
  // BR-04: tickets must be a JSON integer >= 1
  if (typeof tickets !== 'number' || !Number.isInteger(tickets) || tickets < 1) {
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Tickets must be a whole number of at least 1.',
      [{ path: 'tickets', message: 'Must be an integer >= 1' }],
    );
  }
  return tickets;
}
