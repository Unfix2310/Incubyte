import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { readTxNow, type Clock } from '../../clock.js';
import type { Database } from '../../db/client.js';
import { bookings, events, reservations } from '../../db/schema.js';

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

export async function getAdminStats(deps: AdminServiceDeps): Promise<AdminStats> {
  return deps.db.transaction(async (tx) => {
    const now = await readTxNow(tx, deps.clock);
    const nowIso = now.toISOString();

    const confirmedByEvent = tx
      .select({
        eventId: bookings.eventId,
        sold: sql<number>`coalesce(sum(${bookings.tickets}), 0)::int`.as('sold'),
      })
      .from(bookings)
      .where(eq(bookings.status, 'confirmed'))
      .groupBy(bookings.eventId)
      .as('confirmed_by_event');

    const heldByEvent = tx
      .select({
        eventId: reservations.eventId,
        held: sql<number>`coalesce(sum(${reservations.tickets}), 0)::int`.as('held'),
      })
      .from(reservations)
      .where(
        and(
          isNull(reservations.releasedAt),
          isNull(reservations.consumedAt),
          gt(reservations.expiresAt, now),
        ),
      )
      .groupBy(reservations.eventId)
      .as('held_by_event');

    const [eventStats] = await tx
      .select({
        totalEvents: sql<number>`count(*)::int`,
        upcomingEvents: sql<number>`count(*) filter (where ${events.startsAt} > ${nowIso}::timestamptz)::int`,
        ticketsAvailable: sql<number>`coalesce(sum(greatest(0, ${events.capacity} - coalesce(${confirmedByEvent.sold}, 0) - coalesce(${heldByEvent.held}, 0))) filter (where ${events.startsAt} > ${nowIso}::timestamptz), 0)::int`,
        ticketsHeld: sql<number>`coalesce(sum(coalesce(${heldByEvent.held}, 0)) filter (where ${events.startsAt} > ${nowIso}::timestamptz), 0)::int`,
      })
      .from(events)
      .leftJoin(confirmedByEvent, eq(events.id, confirmedByEvent.eventId))
      .leftJoin(heldByEvent, eq(events.id, heldByEvent.eventId));

    const [bookingStats] = await tx
      .select({
        confirmedBookings: sql<number>`count(*)::int`,
      })
      .from(bookings)
      .where(eq(bookings.status, 'confirmed'));

    return {
      totalEvents: eventStats?.totalEvents ?? 0,
      upcomingEvents: eventStats?.upcomingEvents ?? 0,
      confirmedBookings: bookingStats?.confirmedBookings ?? 0,
      ticketsAvailable: eventStats?.ticketsAvailable ?? 0,
      ticketsHeld: eventStats?.ticketsHeld ?? 0,
    };
  });
}
