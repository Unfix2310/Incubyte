import { Calendar, MapPin, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { EventDto } from '../lib/api.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';
import { AvailabilityBadge } from './AvailabilityBadge.js';
import { EventImage } from './EventImage.js';

export interface EventHeroProps {
  event: EventDto | null | undefined;
  hidden?: boolean;
  loading?: boolean;
}

export function EventHero({ event, hidden = false }: EventHeroProps): ReactNode {
  if (hidden || !event) {
    return null;
  }

  return (
    <section
      aria-label="Featured event"
      className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
    >
      <div className="grid items-stretch lg:grid-cols-12">
        <div className="lg:col-span-7">
          <EventImage
            src={event.imageUrl}
            category={event.category}
            alt={event.name}
            priority
            className="h-full"
          />
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/50 bg-surface px-3 py-1 text-xs font-semibold text-accent-text">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Featured event
              </span>
              <AvailabilityBadge
                availability={event.availability}
                seatsAvailable={event.seatsAvailable}
              />
            </div>

            <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {event.name}
            </h2>

            {event.description && (
              <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted">
                {event.description}
              </p>
            )}

            <dl className="mt-5 space-y-2 text-sm text-muted">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Date and time</dt>
                <dd className="tabular-nums">{formatIstTimestamp(event.startsAt)}</dd>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt className="sr-only">Venue</dt>
                <dd>
                  {event.venue}, {event.city}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
            <div>
              <span className="block text-xs text-muted">Starting from</span>
              <span className="font-display text-2xl font-bold text-ink tabular-nums">
                {formatInr(event.pricePaise)}
              </span>
            </div>

            <Link
              to={`/events/${event.id}`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              {event.bookable ? 'Book tickets' : 'View event'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
