import {
  addSeatsSchema,
  createEventBodySchema,
  listEventsQuerySchema,
  ticketBodySchema,
} from '@ticketcraft/shared';
import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import {
  requireAdmin,
  requireAuth,
  type AuthenticatedRequest,
} from '../../http/middleware/auth.js';
import { parseBody } from '../../http/validate.js';
import type { BookingRefGenerator } from '../bookings/reference.js';
import { bookEvent } from '../bookings/service.js';
import { createReservation } from '../reservations/service.js';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  getEventById,
  getEventFacets,
  listEvents,
  updateEvent,
} from './service.js';

export interface EventsRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  generateBookingRef: BookingRefGenerator;
}

export function createEventsRouter(deps: EventsRouterDeps): Router {
  const router = Router();

  const handleList = async (
    req: Parameters<Parameters<Router['get']>[1]>[0],
    res: Parameters<Parameters<Router['get']>[1]>[1],
  ) => {
    const authReq = req as AuthenticatedRequest;
    const query = parseBody(listEventsQuerySchema, req.query);
    const result = await listEvents(deps, query, authReq.auth?.user.role);
    res.status(200).json(result);
  };

  // SPEC §8: static routes must precede /:id so "search" and "facets" are not parsed as UUIDs
  router.get('/', handleList);
  router.get('/search', handleList);
  router.get('/facets', async (_req, res) => {
    const facets = await getEventFacets(deps);
    res.status(200).json(facets);
  });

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

  router.post('/:id/book', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const { tickets } = parseBody(ticketBodySchema, req.body);
    const booking = await bookEvent(
      deps,
      authReq.auth?.user.id ?? '',
      req.params['id'] ?? '',
      tickets,
    );
    res.status(201).json(booking);
  });

  router.post('/:id/reservations', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const { tickets } = parseBody(ticketBodySchema, req.body);
    const reservation = await createReservation(
      deps,
      authReq.auth?.user.id ?? '',
      req.params['id'] ?? '',
      tickets,
    );
    res.status(201).json(reservation);
  });

  return router;
}
