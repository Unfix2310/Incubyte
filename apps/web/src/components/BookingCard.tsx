import { EVENT_CATEGORY_LABELS } from '@ticketcraft/shared';
import { Calendar, CheckCircle2, Clock, MapPin, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { BookingDto } from '../lib/api.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';
import { EventImage } from './EventImage.js';

export interface BookingCardProps {
  booking: BookingDto;
  onRequestCancel?: (booking: BookingDto) => void;
}

function StatusBadge({ status }: { status: BookingDto['displayStatus'] }): ReactNode {
  switch (status) {
    case 'upcoming':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Confirmed
        </span>
      );
    case 'past':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-high px-2.5 py-0.5 text-xs font-semibold text-muted">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Attended
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-danger/35 bg-danger/10 px-2.5 py-0.5 text-xs font-semibold text-danger">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Cancelled
        </span>
      );
  }
}

export function BookingCard({ booking, onRequestCancel }: BookingCardProps): ReactNode {
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="grid sm:grid-cols-12">
        <div className="sm:col-span-4 lg:col-span-3">
          <EventImage
            src={booking.event.imageUrl}
            category={booking.event.category}
            alt={booking.event.name}
            className="h-full"
          />
        </div>

        <div className="flex flex-col justify-between p-5 sm:col-span-8 lg:col-span-9">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold tracking-wide text-accent-text uppercase">
                  {EVENT_CATEGORY_LABELS[booking.event.category]}
                </span>
                <span className="rounded bg-surface-low px-2 py-0.5 font-mono text-xs font-semibold text-ink tabular-nums">
                  {booking.reference}
                </span>
              </div>
              <StatusBadge status={booking.displayStatus} />
            </div>

            <h2 className="mt-2 font-display text-lg font-bold text-ink">
              <Link
                to={`/events/${booking.event.id}`}
                className="hover:text-accent-text focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                {booking.event.name}
              </Link>
            </h2>

            <dl className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Date</dt>
                <dd className="tabular-nums">{formatIstTimestamp(booking.event.startsAt)}</dd>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Venue</dt>
                <dd className="truncate">
                  {booking.event.venue}, {booking.event.city}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <span className="block text-xs text-muted">Tickets</span>
                <span className="font-semibold text-ink tabular-nums">{booking.tickets}</span>
              </div>
              <div>
                <span className="block text-xs text-muted">Total</span>
                <span className="font-display text-base font-bold text-ink tabular-nums">
                  {formatInr(booking.totalPaise)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/bookings/${booking.id}`}
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                View pass
              </Link>
              {booking.canCancel && onRequestCancel && (
                <button
                  type="button"
                  onClick={() => onRequestCancel(booking)}
                  className="inline-flex min-h-11 items-center rounded-lg border border-danger/45 bg-surface px-4 py-2 text-sm font-semibold text-danger transition-colors hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-focus-ring"
                >
                  Cancel booking
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
