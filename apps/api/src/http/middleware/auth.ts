import { AppError, ERROR_CODES } from '@ticketcraft/shared';
import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { users } from '../../db/schema.js';
import { toPublicUser, type PublicUser } from '../../modules/auth/service.js';
import { sessionCookieName, verifySessionToken } from '../../modules/auth/tokens.js';

export interface AuthContext {
  user: PublicUser;
  method: 'cookie' | 'bearer';
}

export type AuthenticatedRequest = Request & {
  auth?: AuthContext;
  authError?: AppError;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findUserById(db: Database, userId: string): Promise<PublicUser | null> {
  if (!UUID_RE.test(userId)) {
    return null;
  }
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row ? toPublicUser(row) : null;
}

export function createResolveAuth(deps: { db: Database; clock: Clock; config: AppConfig }) {
  const cookieName = sessionCookieName(deps.config.NODE_ENV);

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const authHeader = req.headers.authorization;

    // SPEC §9: if Authorization header is present, never fall back to cookie
    if (authHeader !== undefined) {
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        authReq.authError = new AppError(
          'UNAUTHENTICATED',
          ERROR_CODES.UNAUTHENTICATED,
          'Invalid authorization header.',
        );
        next();
        return;
      }
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        authReq.authError = new AppError(
          'UNAUTHENTICATED',
          ERROR_CODES.UNAUTHENTICATED,
          'Missing bearer token.',
        );
        next();
        return;
      }
      try {
        const { sub } = await verifySessionToken(token, deps.config, deps.clock.now());
        const user = await findUserById(deps.db, sub);
        if (!user) {
          authReq.authError = new AppError(
            'UNAUTHENTICATED',
            ERROR_CODES.UNAUTHENTICATED,
            'Authentication required.',
          );
        } else {
          authReq.auth = { user, method: 'bearer' };
        }
      } catch {
        authReq.authError = new AppError(
          'UNAUTHENTICATED',
          ERROR_CODES.UNAUTHENTICATED,
          'Invalid or expired token.',
        );
      }
      next();
      return;
    }

    const rawCookie: unknown = (req.cookies as Record<string, unknown> | undefined)?.[cookieName];
    if (typeof rawCookie === 'string' && rawCookie.length > 0) {
      try {
        const { sub } = await verifySessionToken(rawCookie, deps.config, deps.clock.now());
        const user = await findUserById(deps.db, sub);
        if (user) {
          authReq.auth = { user, method: 'cookie' };
        }
      } catch {
        // Invalid or expired cookie leaves caller anonymous
      }
    }

    next();
  };
}

// SPEC §9: reject invalid/expired/non-Bearer Authorization headers on all routes;
// mounted after CSRF middleware so bad Authorization headers never skip CSRF checks.
export function rejectAuthError(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (authReq.authError) {
    throw authReq.authError;
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (authReq.authError) {
    throw authReq.authError;
  }
  if (!authReq.auth) {
    throw new AppError('UNAUTHENTICATED', ERROR_CODES.UNAUTHENTICATED, 'Authentication required.');
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (authReq.auth?.user.role !== 'admin') {
    throw new AppError('FORBIDDEN', ERROR_CODES.FORBIDDEN, 'Admin privileges required.');
  }
  next();
}
