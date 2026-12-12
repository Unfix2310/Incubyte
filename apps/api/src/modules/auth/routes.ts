import { loginSchema, registerSchema } from '@ticketcraft/shared';
import { Router, type Response } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { requireAuth, type AuthenticatedRequest } from '../../http/middleware/auth.js';
import { parseBody } from '../../http/validate.js';
import { loginUser, registerUser } from './service.js';
import { sessionCookieName } from './tokens.js';

export interface AuthRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

function cookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.NODE_ENV === 'production',
    path: '/',
  };
}

function setSessionCookie(res: Response, config: AppConfig, token: string): void {
  res.cookie(sessionCookieName(config.NODE_ENV), token, {
    ...cookieOptions(config),
    maxAge: config.SESSION_TTL_HOURS * 3600 * 1000,
  });
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = parseBody(registerSchema, req.body);
    const result = await registerUser(deps, input);
    setSessionCookie(res, deps.config, result.token);
    res.status(201).json(result);
  });

  router.post('/login', async (req, res) => {
    const input = parseBody(loginSchema, req.body);
    const result = await loginUser(deps, input);
    setSessionCookie(res, deps.config, result.token);
    res.status(200).json(result);
  });

  router.get('/me', requireAuth, (req, res) => {
    const authReq = req as AuthenticatedRequest;
    res.status(200).json({ user: authReq.auth?.user });
  });

  router.post('/logout', (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (authReq.authError) {
      throw authReq.authError;
    }
    res.clearCookie(sessionCookieName(deps.config.NODE_ENV), cookieOptions(deps.config));
    res.status(204).end();
  });

  return router;
}
