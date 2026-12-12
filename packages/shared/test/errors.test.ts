import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from '../src/errors.js';

describe('errors', () => {
  it('errors: AppError preserves code, status, message, details and ERROR_CODES maps statuses', () => {
    const err = new AppError(
      'INSUFFICIENT_SEATS',
      ERROR_CODES.INSUFFICIENT_SEATS,
      'Not enough seats',
      {
        available: 3,
      },
    );

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe('AppError');
    expect(err.code).toBe('INSUFFICIENT_SEATS');
    expect(err.status).toBe(409);
    expect(err.message).toBe('Not enough seats');
    expect(err.details).toEqual({ available: 3 });
    expect(ERROR_CODES.RATE_LIMITED).toBe(429);
    expect(ERROR_CODES.VALIDATION_ERROR).toBe(400);
  });
});
