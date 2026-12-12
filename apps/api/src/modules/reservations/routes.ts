import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { requireAuth, type AuthenticatedRequest } from '../../http/middleware/auth.js';
import type { BookingRefGenerator } from '../bookings/reference.js';
import { confirmReservation, getReservationById, releaseReservation } from './service.js';

export interface ReservationsRouterDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  generateBookingRef: BookingRefGenerator;
}

export function createReservationsRouter(deps: ReservationsRouterDeps): Router {
  const router = Router();

  router.get('/:id', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const reservation = await getReservationById(
      deps,
      authReq.auth?.user.id ?? '',
      req.params['id'] ?? '',
    );
    res.status(200).json(reservation);
  });

  router.delete('/:id', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    await releaseReservation(deps, authReq.auth?.user.id ?? '', req.params['id'] ?? '');
    res.status(204).end();
  });

  router.post('/:id/confirm', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const result = await confirmReservation(
      deps,
      authReq.auth?.user.id ?? '',
      req.params['id'] ?? '',
    );
    res.status(result.statusCode).json(result.booking);
  });

  return router;
}
