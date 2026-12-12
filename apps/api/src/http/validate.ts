import { AppError, ERROR_CODES } from '@ticketcraft/shared';
import type { z } from 'zod';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function assertUuidParam(value: string): string {
  if (!isUuid(value)) {
    throw new AppError('NOT_FOUND', ERROR_CODES.NOT_FOUND, 'Resource not found.');
  }
  return value;
}

export function parseBody<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Validation failed.',
      details,
    );
  }
  return result.data;
}
