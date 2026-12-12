import { myBookingsQuerySchema } from '@ticketcraft/shared';
import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { requireAuth, type AuthenticatedRequest } from '../../http/middleware/auth.js';
import { parseBody } from '../../http/validate.js';
import { cancelBooking, getBookingById, listMyBookings } from './service.js';

export interface BookingsRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export function createBookingsRouter(deps: BookingsRouterDeps): Router {
  const router = Router();

  router.get('/me', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const query = parseBody(myBookingsQuerySchema, req.query);
    const result = await listMyBookings(deps, authReq.auth?.user.id ?? '', query);
    res.status(200).json(result);
  });

  router.get('/:id', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const booking = await getBookingById(deps, authReq.auth?.user.id ?? '', req.params['id'] ?? '');
    res.status(200).json(booking);
  });

  router.post('/:id/cancel', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const cancelled = await cancelBooking(
      deps,
      authReq.auth?.user.id ?? '',
      req.params['id'] ?? '',
    );
    res.status(200).json(cancelled);
  });

  return router;
}
