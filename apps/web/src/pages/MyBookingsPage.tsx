import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BookingCard } from '../components/BookingCard.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { Pagination } from '../components/ui/Pagination.js';
import { EmptyState, ErrorState } from '../components/ui/StateBlocks.js';
import { useToast } from '../components/ui/Toast.js';
import { ApiError, apiFetch, type BookingDto, type BookingsMeResponse } from '../lib/api.js';
import { formatInr } from '../lib/format.js';

type BookingsView = 'upcoming' | 'past' | 'cancelled';

function parseView(raw: string | null): BookingsView {
  if (raw === 'past' || raw === 'cancelled') return raw;
  return 'upcoming';
}

function emptyCopy(view: BookingsView): { title: string; description: string; showCta: boolean } {
  switch (view) {
    case 'upcoming':
      return {
        title: 'No upcoming bookings',
        description: 'Explore live concerts, comedy, theatre, and conferences to book tickets.',
        showCta: true,
      };
    case 'past':
      return {
        title: 'No past bookings',
        description: 'Events you have attended will appear here after they conclude.',
        showCta: false,
      };
    case 'cancelled':
      return {
        title: 'No cancelled bookings',
        description: 'Any bookings you cancel before the event starts are recorded here.',
        showCta: false,
      };
  }
}

export default function MyBookingsPage(): ReactNode {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const view = parseView(searchParams.get('view'));
  const rawPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [pendingCancel, setPendingCancel] = useState<BookingDto | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['bookings', 'me', view, page],
    queryFn: () =>
      apiFetch<BookingsMeResponse>(`/api/bookings/me?view=${view}&page=${page}&pageSize=12`),
    refetchOnWindowFocus: true,
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<BookingDto>(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
      }),
    onSuccess: async (updated) => {
      setPendingCancel(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      showToast(
        `Booking ${updated.reference} cancelled. ${updated.tickets} ${
          updated.tickets === 1 ? 'seat' : 'seats'
        } returned to availability.`,
        'success',
      );
    },
    onError: async (err) => {
      setPendingCancel(null);
      const message =
        err instanceof ApiError ? err.message : 'Unable to cancel booking. Please try again.';
      showToast(message, 'error');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
      ]);
    },
  });

  const switchView = (nextView: BookingsView) => {
    setSearchParams(nextView === 'upcoming' ? {} : { view: nextView });
  };

  const handlePageChange = (nextPage: number) => {
    const next = new URLSearchParams();
    if (view !== 'upcoming') next.set('view', view);
    if (nextPage > 1) next.set('page', String(nextPage));
    setSearchParams(next);
  };

  const counts = bookingsQuery.data?.counts ?? { upcoming: 0, past: 0, cancelled: 0 };
  const tabs: Array<{ key: BookingsView; label: string; count: number }> = [
    { key: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { key: 'past', label: 'Past', count: counts.past },
    { key: 'cancelled', label: 'Cancelled', count: counts.cancelled },
  ];

  const items = bookingsQuery.data?.items ?? [];
  const empty = emptyCopy(view);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">My Bookings</h1>
        <p className="mt-1.5 text-sm text-muted">
          View your confirmed passes and manage upcoming cancellations.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Booking categories"
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        {tabs.map((tab) => {
          const active = tab.key === view;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchView(tab.key)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring ${
                active
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border-strong bg-surface text-ink hover:bg-surface-low'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                  active ? 'bg-on-accent/15 text-on-accent' : 'bg-surface-low text-muted'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {bookingsQuery.isLoading ? (
        <div role="status" aria-label="Loading bookings" className="space-y-4">
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="h-44 animate-pulse rounded-2xl bg-surface-high" />
          ))}
        </div>
      ) : bookingsQuery.isError ? (
        <ErrorState
          title="Could not load your bookings"
          message={
            bookingsQuery.error instanceof ApiError
              ? bookingsQuery.error.message
              : 'Unable to fetch bookings right now.'
          }
          onRetry={() => void bookingsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={empty.title}
          description={empty.description}
          action={
            empty.showCta ? (
              <Link
                to="/"
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                Discover events
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              onRequestCancel={(selected) => setPendingCancel(selected)}
            />
          ))}
          {bookingsQuery.data && (
            <Pagination
              page={bookingsQuery.data.page}
              pageSize={bookingsQuery.data.pageSize}
              total={bookingsQuery.data.total}
              onPageChange={handlePageChange}
            />
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingCancel)}
        title="Cancel this booking?"
        description="Cancelling marks this booking as cancelled and releases your tickets immediately."
        confirmLabel="Confirm cancellation"
        cancelLabel="Keep booking"
        tone="danger"
        busy={cancelMutation.isPending}
        onClose={() => setPendingCancel(null)}
        onConfirm={() => {
          if (pendingCancel) {
            cancelMutation.mutate(pendingCancel.id);
          }
        }}
      >
        {pendingCancel && (
          <dl className="space-y-2 rounded-xl border border-border bg-surface-low p-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Reference</dt>
              <dd className="font-mono font-semibold text-ink tabular-nums">
                {pendingCancel.reference}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Event</dt>
              <dd className="text-right font-semibold text-ink">{pendingCancel.event.name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Tickets</dt>
              <dd className="font-medium text-ink tabular-nums">{pendingCancel.tickets}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-border pt-2 font-display font-bold text-ink">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(pendingCancel.totalPaise)}</dd>
            </div>
          </dl>
        )}
      </ConfirmDialog>
    </div>
  );
}
