import { addSeatsSchema, createEventBodySchema } from '@ticketcraft/shared';
import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { requireAdmin, requireAuth } from '../../http/middleware/auth.js';
import { parseBody } from '../../http/validate.js';
import { addEventSeats, createEvent, deleteEvent, getEventById, updateEvent } from './service.js';

export interface EventsRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createEventsRouter(deps: EventsRouterDeps): Router {
  const router = Router();

  router.get('/:id', async (req, res) => {
    const id = req.params['id'] ?? '';
    const event = await getEventById(deps, id);
    res.status(200).json(event);
  });

  router.post('/', requireAuth, requireAdmin, async (req, res) => {
    const input = parseBody(createEventBodySchema(deps.clock.now()), req.body);
    const created = await createEvent(deps, input);
    res.status(201).json(created);
  });

  router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
    const input = parseBody(createEventBodySchema(deps.clock.now()), req.body);
    const updated = await updateEvent(deps, req.params['id'] ?? '', input);
    res.status(200).json(updated);
  });

  router.post('/:id/add-seats', requireAuth, requireAdmin, async (req, res) => {
    const { seats } = parseBody(addSeatsSchema, req.body);
    const updated = await addEventSeats(deps, req.params['id'] ?? '', seats);
    res.status(200).json(updated);
  });

  router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
    await deleteEvent(deps, req.params['id'] ?? '');
    res.status(204).end();
  });

  return router;
}
