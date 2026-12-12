import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarCheck, Layers, Ticket, TicketCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.js';
import { AdminShell } from '../../components/admin/AdminShell.js';
import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.js';
import { ApiError, apiFetch, type AdminStatsDto, type EventListResponse } from '../../lib/api.js';
import { formatInr, formatIstTimestamp } from '../../lib/format.js';

export default function AdminDashboardPage(): ReactNode {
  const statsQuery = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => apiFetch<AdminStatsDto>('/api/admin/stats'),
    refetchOnWindowFocus: true,
  });

  const upcomingQuery = useQuery({
    queryKey: ['events', 'admin-overview'],
    queryFn: () => apiFetch<EventListResponse>('/api/events?scope=upcoming&pageSize=5'),
    refetchOnWindowFocus: true,
  });

  const stats = statsQuery.data;

  const statCards = [
    {
      label: 'Total events',
      value: stats?.totalEvents ?? 0,
      icon: Layers,
    },
    {
      label: 'Upcoming events',
      value: stats?.upcomingEvents ?? 0,
      icon: CalendarCheck,
    },
    {
      label: 'Confirmed bookings',
      value: stats?.confirmedBookings ?? 0,
      icon: TicketCheck,
    },
    {
      label: 'Tickets available',
      value: stats?.ticketsAvailable ?? 0,
      icon: Ticket,
    },
  ];

  return (
    <AdminShell>
      {statsQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading admin stats"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-high" />
          ))}
        </div>
      ) : statsQuery.isError ? (
        <ErrorState
          title="Could not load admin stats"
          message={
            statsQuery.error instanceof ApiError
              ? statsQuery.error.message
              : 'Unable to fetch dashboard totals.'
          }
          onRetry={() => void statsQuery.refetch()}
        />
      ) : (
        <section aria-label="Platform metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border border-border bg-surface p-5 shadow-xs"
              >
                <div className="flex items-center justify-between text-muted">
                  <span className="text-sm font-medium">{card.label}</span>
                  <Icon className="h-4 w-4 text-accent-text" aria-hidden="true" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-ink tabular-nums">
                  {card.value}
                </p>
              </div>
            );
          })}
        </section>
      )}

      <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">Upcoming schedule</h2>
          <Link
            to="/admin/events"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline"
          >
            Manage events
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {upcomingQuery.isLoading ? (
          <div className="h-40 animate-pulse rounded-xl bg-surface-high" />
        ) : upcomingQuery.isError ? (
          <ErrorState
            message={
              upcomingQuery.error instanceof ApiError
                ? upcomingQuery.error.message
                : 'Could not load upcoming events.'
            }
            onRetry={() => void upcomingQuery.refetch()}
          />
        ) : !upcomingQuery.data || upcomingQuery.data.items.length === 0 ? (
          <EmptyState
            title="No upcoming events"
            description="Create a new event to publish tickets to the discovery feed."
            action={
              <Link
                to="/admin/events/new"
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
              >
                Create event
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold text-muted uppercase">
                  <th className="py-3 pr-4">Event</th>
                  <th className="py-3 pr-4">Date (IST)</th>
                  <th className="py-3 pr-4">Price</th>
                  <th className="py-3 pr-4">Seats left</th>
                  <th className="py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {upcomingQuery.data.items.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-3.5 pr-4">
                      <Link
                        to={`/admin/events/${ev.id}/edit`}
                        className="font-semibold text-ink hover:text-accent-text"
                      >
                        {ev.name}
                      </Link>
                      <span className="block text-xs text-muted">
                        {ev.code} · {ev.city}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-muted tabular-nums">
                      {formatIstTimestamp(ev.startsAt)}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-ink tabular-nums">
                      {formatInr(ev.pricePaise)}
                    </td>
                    <td className="py-3.5 pr-4 text-ink tabular-nums">
                      {ev.seatsAvailable} / {ev.capacity}
                    </td>
                    <td className="py-3.5 text-right">
                      <AvailabilityBadge
                        availability={ev.availability}
                        seatsAvailable={ev.seatsAvailable}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminShell>
  );
}
