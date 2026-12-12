import { Router } from 'express';
import type { Clock } from '../../clock.js';
import type { Database } from '../../db/client.js';
import { requireAdmin, requireAuth } from '../../http/middleware/auth.js';
import { getAdminStats } from './service.js';

export interface AdminRouterDeps {
  db: Database;
  clock: Clock;
}

export function createAdminRouter(deps: AdminRouterDeps): Router {
  const router = Router();

  router.get('/stats', requireAuth, requireAdmin, async (_req, res) => {
    const stats = await getAdminStats(deps);
    res.status(200).json(stats);
  });

  return router;
}
