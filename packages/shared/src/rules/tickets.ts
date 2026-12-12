import { AppError, ERROR_CODES } from '../errors.js';

export interface ValidateTicketOptions {
  seatsAvailable: number;
  maxTickets?: number;
}

export function validateTicketCount(tickets: unknown, options: ValidateTicketOptions): number {
  // BR-04: 1) integer >= 1, 2) availability check before reservation ticket limit (D21)
  if (typeof tickets !== 'number' || !Number.isInteger(tickets) || tickets < 1) {
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Tickets must be a whole number of at least 1.',
      [{ path: 'tickets', message: 'Must be an integer >= 1' }],
    );
  }
  if (tickets > options.seatsAvailable) {
    throw new AppError(
      'INSUFFICIENT_SEATS',
      ERROR_CODES.INSUFFICIENT_SEATS,
      `Only ${options.seatsAvailable} seats are available.`,
      { available: options.seatsAvailable },
    );
  }
  if (options.maxTickets !== undefined && tickets > options.maxTickets) {
    throw new AppError(
      'TICKET_LIMIT_EXCEEDED',
      ERROR_CODES.TICKET_LIMIT_EXCEEDED,
      `You can reserve at most ${options.maxTickets} tickets at a time.`,
      { max: options.maxTickets },
    );
  }
  return tickets;
}
