import { EVENT_CATEGORY_LABELS } from '@ticketcraft/shared';
import { Calendar, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { EventDto } from '../lib/api.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';
import { AvailabilityBadge } from './AvailabilityBadge.js';
import { EventImage } from './EventImage.js';

export interface EventCardProps {
  event: EventDto;
}

function getDisabledCtaLabel(availability: EventDto['availability']): string {
  switch (availability) {
    case 'coming_soon':
      return 'Coming soon';
    case 'sold_out':
      return 'Sold out';
    case 'started':
      return 'Closed';
    default:
      return 'Unavailable';
  }
}

export function EventCard({ event }: EventCardProps): ReactNode {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-shadow hover:shadow-md">
      <Link
        to={`/events/${event.id}`}
        className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <EventImage src={event.imageUrl} category={event.category} alt={event.name} />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-accent-text uppercase">
            {EVENT_CATEGORY_LABELS[event.category]}
          </span>
          <AvailabilityBadge
            availability={event.availability}
            seatsAvailable={event.seatsAvailable}
          />
        </div>

        <h2 className="mt-2.5 font-display text-lg font-bold tracking-tight text-ink">
          <Link
            to={`/events/${event.id}`}
            className="hover:text-accent-text focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            {event.name}
          </Link>
        </h2>

        <dl className="mt-3 space-y-1.5 text-sm text-muted">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <dt className="sr-only">Date</dt>
            <dd className="tabular-nums">{formatIstTimestamp(event.startsAt)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <dt className="sr-only">Location</dt>
            <dd className="truncate">
              {event.venue}, {event.city}
            </dd>
          </div>
        </dl>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
          <div className="mt-0.5">
            <span className="block text-xs text-muted">Per ticket</span>
            <span className="font-display text-lg font-bold text-ink tabular-nums">
              {formatInr(event.pricePaise)}
            </span>
          </div>

          {event.bookable ? (
            <Link
              to={`/events/${event.id}`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              Book
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex min-h-11 cursor-not-allowed items-center justify-center rounded-lg border border-border-strong bg-surface-low px-4 py-2 text-sm font-semibold text-muted opacity-80"
            >
              {getDisabledCtaLabel(event.availability)}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
