import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS } from '@ticketcraft/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, PlusCircle, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AddSeatsDialog } from '../../components/admin/AddSeatsDialog.js';
import { AdminShell } from '../../components/admin/AdminShell.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { Pagination } from '../../components/ui/Pagination.js';
import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.js';
import { useToast } from '../../components/ui/Toast.js';
import {
  ApiError,
  apiFetch,
  type AdminEventDto,
  type EventFacetsResponse,
  type EventListResponse,
} from '../../lib/api.js';
import { formatInr, formatIstTimestamp } from '../../lib/format.js';

function formatDeleteError(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return 'Unable to delete event. Please try again.';
  }
  const details = err.details as { retryAfterSeconds?: number } | undefined;
  if (
    err.code === 'EVENT_HAS_ACTIVE_RESERVATIONS' &&
    typeof details?.retryAfterSeconds === 'number'
  ) {
    return `${err.message} Retry in ${details.retryAfterSeconds} seconds.`;
  }
  return err.message;
}

export default function AdminEventsPage(): ReactNode {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [searchDraft, setSearchDraft] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);

  const [addSeatsTarget, setAddSeatsTarget] = useState<AdminEventDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminEventDto | null>(null);

  useEffect(() => {
    const trimmed = searchDraft.trim();
    const timer = setTimeout(() => {
      if (trimmed !== q) {
        setQ(trimmed);
        setPage(1);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchDraft, q]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      scope: 'all',
      page: String(page),
      pageSize: '10',
    });
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (city) params.set('city', city);
    return params.toString();
  }, [q, category, city, page]);

  const facetsQuery = useQuery({
    queryKey: ['events', 'facets'],
    queryFn: () => apiFetch<EventFacetsResponse>('/api/events/facets'),
  });

  const eventsQuery = useQuery({
    queryKey: ['events', 'admin-list', queryString],
    queryFn: () => apiFetch<EventListResponse<AdminEventDto>>(`/api/events?${queryString}`),
    refetchOnWindowFocus: true,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async (_data, deletedId) => {
      const deletedName = deleteTarget?.name ?? deletedId;
      setDeleteTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      showToast(`Deleted "${deletedName}".`, 'success');
    },
    onError: (err) => {
      setDeleteTarget(null);
      showToast(formatDeleteError(err), 'error');
    },
  });

  const items = eventsQuery.data?.items ?? [];

  return (
    <AdminShell>
      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="admin-events-search" className="block text-xs font-medium text-muted">
            Search events
          </label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id="admin-events-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Name or venue..."
              className="min-h-11 w-full rounded-lg border border-border-strong bg-surface py-2 pr-3 pl-9 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
            />
          </div>
        </div>

        <div>
          <label htmlFor="admin-events-category" className="block text-xs font-medium text-muted">
            Category
          </label>
          <select
            id="admin-events-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <option value="">All categories</option>
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {EVENT_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="admin-events-city" className="block text-xs font-medium text-muted">
            City
          </label>
          <select
            id="admin-events-city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <option value="">All cities</option>
            {(facetsQuery.data?.cities ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {eventsQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading events table"
          className="h-64 animate-pulse rounded-2xl bg-surface-high"
        />
      ) : eventsQuery.isError ? (
        <ErrorState
          title="Could not load events"
          message={
            eventsQuery.error instanceof ApiError
              ? eventsQuery.error.message
              : 'Unable to fetch admin events list.'
          }
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No events found"
          description="Try clearing search filters or create a new event."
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
        <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-6">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold text-muted uppercase">
                  <th className="py-3 pr-4">Event</th>
                  <th className="py-3 pr-4">Date (IST)</th>
                  <th className="py-3 pr-4">Price</th>
                  <th className="py-3 pr-4">Sold / Capacity</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((ev) => {
                  const isPast = ev.availability === 'started';
                  return (
                    <tr key={ev.id} className={isPast ? 'opacity-80' : undefined}>
                      <td className="py-3.5 pr-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">{ev.name}</span>
                          {ev.isFeatured && (
                            <span className="rounded-full border border-accent/50 bg-surface px-2 py-0.5 text-xs font-semibold text-accent-text">
                              Featured
                            </span>
                          )}
                          {isPast && (
                            <span className="rounded-full border border-border bg-surface-high px-2 py-0.5 text-xs font-semibold text-muted">
                              Past
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 block text-xs text-muted">
                          {ev.code} · {ev.venue}, {ev.city}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4 text-muted tabular-nums">
                        {formatIstTimestamp(ev.startsAt)}
                      </td>
                      <td className="py-3.5 pr-4 font-medium text-ink tabular-nums">
                        {formatInr(ev.pricePaise)}
                      </td>
                      <td className="py-3.5 pr-4 text-ink tabular-nums">
                        {ev.ticketsSold} / {ev.capacity}
                      </td>
                      <td className="py-3.5 pr-4">
                        <AvailabilityBadge
                          availability={ev.availability}
                          seatsAvailable={ev.seatsAvailable}
                        />
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isPast ? (
                            <button
                              type="button"
                              disabled
                              aria-label={`Edit ${ev.name}`}
                              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-surface-low px-3 py-1.5 text-xs font-medium text-muted opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                          ) : (
                            <Link
                              to={`/admin/events/${ev.id}/edit`}
                              aria-label={`Edit ${ev.name}`}
                              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Link>
                          )}

                          <button
                            type="button"
                            disabled={isPast}
                            onClick={() => setAddSeatsTarget(ev)}
                            aria-label={`Add seats to ${ev.name}`}
                            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-low disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-focus-ring"
                          >
                            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Add seats
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ev)}
                            aria-label={`Delete ${ev.name}`}
                            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-danger/45 bg-surface px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-focus-ring"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {eventsQuery.data && (
            <Pagination
              page={eventsQuery.data.page}
              pageSize={eventsQuery.data.pageSize}
              total={eventsQuery.data.total}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <AddSeatsDialog event={addSeatsTarget} onClose={() => setAddSeatsTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete event?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (${deleteTarget.code}). Events with bookings cannot be deleted.`
            : undefined
        }
        confirmLabel="Confirm delete"
        tone="danger"
        busy={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />
    </AdminShell>
  );
}
