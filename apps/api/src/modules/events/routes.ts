import { createEventBodySchema } from '@ticketcraft/shared';
import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { requireAdmin, requireAuth } from '../../http/middleware/auth.js';
import { parseBody } from '../../http/validate.js';
import { createEvent } from './service.js';

export interface EventsRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createEventsRouter(deps: EventsRouterDeps): Router {
  const router = Router();

  router.post('/', requireAuth, requireAdmin, async (req, res) => {
    const input = parseBody(createEventBodySchema(deps.clock.now()), req.body);
    const created = await createEvent(deps, input);
    res.status(201).json(created);
  });

  return router;
}
