import { loginSchema, registerSchema } from '@ticketcraft/shared';
import { Router, type Response } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { parseBody } from '../../http/validate.js';
import { loginUser, registerUser } from './service.js';
import { sessionCookieName } from './tokens.js';

export interface AuthRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

function setSessionCookie(res: Response, config: AppConfig, token: string): void {
  res.cookie(sessionCookieName(config.NODE_ENV), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    path: '/',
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

  router.get('/me', (_req, res) => {
    res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'not implemented' } });
  });

  router.post('/logout', (_req, res) => {
    res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'not implemented' } });
  });

  return router;
}
