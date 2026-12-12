import type { Clock } from '../../clock.js';
import type { Database } from '../../db/client.js';

export interface AdminStats {
  totalEvents: number;
  upcomingEvents: number;
  confirmedBookings: number;
  ticketsAvailable: number;
  ticketsHeld: number;
}

export interface AdminServiceDeps {
  db: Database;
  clock: Clock;
}

export async function getAdminStats(_deps: AdminServiceDeps): Promise<AdminStats> {
  throw new Error('not implemented');
}
