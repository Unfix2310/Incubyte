export const ERROR_CODES = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  CSRF_REJECTED: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  EVENT_CODE_TAKEN: 409,
  INSUFFICIENT_SEATS: 409,
  TICKET_LIMIT_EXCEEDED: 409,
  EVENT_STARTED: 409,
  ALREADY_CANCELLED: 409,
  CANCEL_WINDOW_CLOSED: 409,
  CAPACITY_BELOW_COMMITTED: 409,
  EVENT_HAS_BOOKINGS: 409,
  EVENT_HAS_ACTIVE_RESERVATIONS: 409,
  RESERVATION_EXPIRED: 409,
  RESERVATION_RELEASED: 409,
  RESERVATION_CONSUMED: 409,
  RATE_LIMITED: 429,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
