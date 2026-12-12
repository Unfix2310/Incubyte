import { AppError, ERROR_CODES } from '@ticketcraft/shared';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../../config/env.js';
import type { AuthenticatedRequest } from './auth.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createCsrfMiddleware(config: AppConfig) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!UNSAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    // SPEC §9: only a successfully authenticated Bearer request skips CSRF checks
    const authReq = req as AuthenticatedRequest;
    if (authReq.auth?.method === 'bearer') {
      next();
      return;
    }

    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin !== config.APP_ORIGIN) {
      throw new AppError('CSRF_REJECTED', ERROR_CODES.CSRF_REJECTED, 'Origin mismatch.');
    }

    const secFetchSite = req.headers['sec-fetch-site'];
    if (
      typeof secFetchSite === 'string' &&
      secFetchSite !== 'same-origin' &&
      secFetchSite !== 'none'
    ) {
      throw new AppError(
        'CSRF_REJECTED',
        ERROR_CODES.CSRF_REJECTED,
        'Cross-site request rejected.',
      );
    }

    if (req.headers['x-requested-with'] !== 'ticketcraft') {
      throw new AppError(
        'CSRF_REJECTED',
        ERROR_CODES.CSRF_REJECTED,
        'Missing required CSRF header.',
      );
    }

    next();
  };
}
