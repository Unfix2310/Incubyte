import { AppError } from '@ticketcraft/shared';
import type { NextFunction, Request, Response } from 'express';

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    const body: { error: { code: string; message: string; details?: unknown } } = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    if (err.details !== undefined) {
      body.error.details = err.details;
      if (
        err.status === 429 &&
        typeof err.details === 'object' &&
        err.details !== null &&
        'retryAfterSeconds' in err.details
      ) {
        const retryAfter = (err.details as { retryAfterSeconds: unknown }).retryAfterSeconds;
        if (typeof retryAfter === 'number' && Number.isFinite(retryAfter)) {
          res.setHeader('Retry-After', String(retryAfter));
        }
      }
    }
    res.status(err.status).json(body);
    return;
  }

  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Malformed JSON request body.',
      },
    });
    return;
  }

  const log = (req as Request & { log?: { error?: (obj: unknown, msg: string) => void } }).log;
  log?.error?.({ err }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
}
