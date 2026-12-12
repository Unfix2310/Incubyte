import { registerSchema } from '@ticketcraft/shared';
import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { parseBody } from '../../http/validate.js';
import { registerUser } from './service.js';
import { sessionCookieName } from './tokens.js';

export interface AuthRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = parseBody(registerSchema, req.body);
    const result = await registerUser(deps, input);
    res.cookie(sessionCookieName(deps.config.NODE_ENV), result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: deps.config.NODE_ENV === 'production',
      path: '/',
      maxAge: deps.config.SESSION_TTL_HOURS * 3600 * 1000,
    });
    res.status(201).json(result);
  });

  return router;
}
