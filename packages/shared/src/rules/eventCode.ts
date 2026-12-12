import { AppError, ERROR_CODES } from '../errors.js';

// BR-01: Event code is trimmed, uppercased, 3..30 chars starting with alphanumeric
export const EVENT_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{2,29}$/;

export function normalizeEventCode(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!EVENT_CODE_REGEX.test(normalized)) {
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Event code must be 3 to 30 characters using A-Z, 0-9, and hyphens, starting with A-Z or 0-9.',
      [{ path: 'code', message: 'Invalid event code format' }],
    );
  }
  return normalized;
}
