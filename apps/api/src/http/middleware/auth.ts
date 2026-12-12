import type { NextFunction, Request, Response } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import type { PublicUser } from '../../modules/auth/service.js';

export interface AuthContext {
  user: PublicUser;
  method: 'cookie' | 'bearer';
}

export type AuthenticatedRequest = Request & {
  auth?: AuthContext;
  authError?: unknown;
};

export function createResolveAuth(_deps: { db: Database; clock: Clock; config: AppConfig }) {
  return async (_req: Request, _res: Response, next: NextFunction): Promise<void> => {
    next();
  };
}

export function requireAuth(_req: Request, _res: Response, _next: NextFunction): void {
  throw new Error('not implemented');
}
