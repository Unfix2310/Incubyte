import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, MapPin, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ErrorState } from '../components/ui/StateBlocks.js';
import { ApiError, apiFetch, type BookingDto } from '../lib/api.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';

export default function BookingConfirmationPage(): ReactNode {
  const { id = '' } = useParams();

  const bookingQuery = useQuery({
    queryKey: ['bookings', 'detail', id],
    queryFn: () => apiFetch<BookingDto>(`/api/bookings/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });

  if (bookingQuery.isLoading) {
    return (
      <div role="status" aria-label="Loading booking confirmation" className="mx-auto max-w-2xl">
        <div className="h-72 animate-pulse rounded-2xl bg-surface-high" />
      </div>
    );
  }

  if (bookingQuery.isError) {
    const err = bookingQuery.error;
    if (err instanceof ApiError && err.status === 404) {
      return (
        <section className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-ink">Booking not found</h1>
          <p className="mt-2 text-sm text-muted">We could not find that booking in your account.</p>
          <div className="mt-6 flex justify-center">
            <Link
              to="/my-bookings"
              className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              View My Bookings
            </Link>
          </div>
        </section>
      );
    }

    return (
      <ErrorState
        title="Could not load booking"
        message={err instanceof ApiError ? err.message : 'Unable to fetch booking details.'}
        onRetry={() => void bookingQuery.refetch()}
      />
    );
  }

  const booking = bookingQuery.data;
  if (!booking) return null;

  return (
    <section className="mx-auto max-w-2xl py-2 sm:py-4">
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="border-b border-border bg-surface-low p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/10 px-3 py-1 text-xs font-semibold text-success">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {booking.status === 'confirmed' ? 'Booking confirmed' : 'Cancelled'}
            </span>
            <span className="text-xs font-medium text-muted">
              Booked {formatIstTimestamp(booking.bookedAt)}
            </span>
          </div>

          <p className="mt-4 text-xs font-medium tracking-wider text-muted uppercase">
            Booking reference
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-ink tabular-nums sm:text-3xl">
            {booking.reference}
          </p>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              {booking.event.name}
            </h1>
            <dl className="mt-4 space-y-2 text-sm text-muted">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                <dt className="sr-only">Event date</dt>
                <dd className="tabular-nums">{formatIstTimestamp(booking.event.startsAt)}</dd>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                <dt className="sr-only">Venue</dt>
                <dd>
                  {booking.event.venue}, {booking.event.city}
                </dd>
              </div>
            </dl>
          </div>

          <dl className="space-y-3 rounded-xl border border-border bg-surface-low p-5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Tickets</dt>
              <dd className="font-semibold text-ink tabular-nums">{booking.tickets}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Price per ticket</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatInr(booking.unitPricePaise)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3 font-display text-base font-bold text-ink">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(booking.totalPaise)}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/my-bookings"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              View My Bookings
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              Discover more events
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
