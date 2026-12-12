import { computeTotal, EVENT_CATEGORY_LABELS } from '@ticketcraft/shared';
import { focusManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calendar, Lock, MapPin, Ticket } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AvailabilityBadge } from '../components/AvailabilityBadge.js';
import { EventImage } from '../components/EventImage.js';
import { TicketStepper } from '../components/TicketStepper.js';
import { ErrorState } from '../components/ui/StateBlocks.js';
import { ApiError, apiFetch, type EventDto, type ReservationDto } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';

const MAX_RESERVE_TICKETS = 10;

function parsePositiveTickets(raw: string | null): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function getUnavailableLabel(availability: EventDto['availability']): string {
  switch (availability) {
    case 'coming_soon':
      return 'Coming soon';
    case 'sold_out':
      return 'Sold out';
    case 'started':
      return 'Booking closed';
    default:
      return 'Unavailable';
  }
}

export default function EventDetailPage(): ReactNode {
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [tickets, setTickets] = useState(() => parsePositiveTickets(searchParams.get('tickets')));
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const onFocus = () => focusManager.setFocused(true);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const eventQuery = useQuery({
    queryKey: ['events', 'detail', id],
    queryFn: () => apiFetch<EventDto>(`/api/events/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (eventQuery.data) {
      const cap = Math.max(1, Math.min(eventQuery.data.seatsAvailable, MAX_RESERVE_TICKETS));
      setTickets((prev) => Math.max(1, Math.min(cap, prev)));
    }
  }, [eventQuery.data]);

  const reserveMutation = useMutation({
    mutationFn: (count: number) =>
      apiFetch<ReservationDto>(`/api/events/${encodeURIComponent(id)}/reservations`, {
        method: 'POST',
        body: JSON.stringify({ tickets: count }),
      }),
    onSuccess: async (reservation) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      void navigate(`/checkout/${reservation.id}`);
    },
    onError: async (err) => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          const next = encodeURIComponent(`/events/${id}?tickets=${tickets}`);
          void navigate(`/login?next=${next}`);
          return;
        }
        if (err.code === 'INSUFFICIENT_SEATS') {
          const details = err.details as { available?: number } | undefined;
          const avail = typeof details?.available === 'number' ? details.available : 0;
          setTickets(Math.max(1, Math.min(avail, MAX_RESERVE_TICKETS)));
          setActionError(err.message);
          await eventQuery.refetch();
          return;
        }
        if (err.code === 'TICKET_LIMIT_EXCEEDED') {
          const details = err.details as { max?: number } | undefined;
          const max = typeof details?.max === 'number' ? details.max : MAX_RESERVE_TICKETS;
          setTickets(Math.max(1, Math.min(tickets, max)));
          setActionError(`You can reserve up to ${max} tickets per checkout.`);
          return;
        }
        if (err.code === 'RATE_LIMITED') {
          const details = err.details as { retryAfterSeconds?: number } | undefined;
          const retryNote =
            typeof details?.retryAfterSeconds === 'number'
              ? ` Retry in ${details.retryAfterSeconds} seconds.`
              : '';
          setActionError(`${err.message}${retryNote}`);
          return;
        }
        if (err.code === 'EVENT_STARTED') {
          setActionError(err.message);
          await eventQuery.refetch();
          return;
        }
        setActionError(err.message);
      } else {
        setActionError('Unable to reserve tickets. Please try again.');
      }
    },
  });

  if (eventQuery.isLoading) {
    return (
      <div role="status" aria-label="Loading event details" className="space-y-6">
        <div className="h-5 w-32 animate-pulse rounded bg-surface-high" />
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="aspect-video animate-pulse rounded-2xl bg-surface-high lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-2xl bg-surface-high lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (eventQuery.isError) {
    const err = eventQuery.error;
    if (err instanceof ApiError && err.status === 404) {
      return (
        <section className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-ink">Event not found</h1>
          <p className="mt-2 text-sm text-muted">
            This event may have been removed or the link is incorrect.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              Browse upcoming events
            </Link>
          </div>
        </section>
      );
    }

    return (
      <ErrorState
        title="Could not load event"
        message={err instanceof ApiError ? err.message : 'Unable to fetch event details.'}
        onRetry={() => void eventQuery.refetch()}
      />
    );
  }

  const event = eventQuery.data;
  if (!event) return null;

  const maxSelectable = Math.max(1, Math.min(event.seatsAvailable, MAX_RESERVE_TICKETS));
  const clampedTickets = Math.max(1, Math.min(maxSelectable, tickets));
  const totalPaise = computeTotal(event.pricePaise, clampedTickets);

  const handlePrimaryCta = () => {
    setActionError(null);
    if (!user) {
      const next = encodeURIComponent(`/events/${event.id}?tickets=${clampedTickets}`);
      void navigate(`/login?next=${next}`);
      return;
    }
    reserveMutation.mutate(clampedTickets);
  };

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to events
      </Link>

      <div className="grid items-start gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <EventImage src={event.imageUrl} category={event.category} alt={event.name} priority />
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold tracking-wide text-accent-text uppercase">
                {EVENT_CATEGORY_LABELS[event.category]}
              </span>
              <span className="text-xs font-medium text-muted">Code: {event.code}</span>
              <AvailabilityBadge
                availability={event.availability}
                seatsAvailable={event.seatsAvailable}
              />
            </div>

            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              {event.name}
            </h1>

            <dl className="mt-5 grid gap-3 border-y border-border py-4 text-sm sm:grid-cols-2">
              <div className="space-y-1">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted">
                  <Calendar className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <span>Date & time (IST)</span>
                </dt>
                <dd className="pl-6 font-medium text-ink tabular-nums">
                  {formatIstTimestamp(event.startsAt)}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted">
                  <MapPin className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <span>Venue</span>
                </dt>
                <dd className="pl-6 font-medium text-ink">
                  {event.venue}, {event.city}
                </dd>
              </div>
            </dl>

            <div className="mt-5">
              <h2 className="font-display text-base font-semibold text-ink">About this event</h2>
              <p className="mt-2 leading-relaxed whitespace-pre-line text-muted">
                {event.description || 'Details will be shared closer to the event date.'}
              </p>
            </div>
          </div>
        </div>

        <aside className="rounded-2xl border border-border bg-surface p-6 shadow-xs lg:sticky lg:top-24 lg:col-span-5">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-4">
            <div>
              <span className="text-xs font-medium text-muted">Ticket price</span>
              <p className="font-display text-2xl font-bold text-ink tabular-nums">
                {formatInr(event.pricePaise)}
              </p>
            </div>
            <AvailabilityBadge
              availability={event.availability}
              seatsAvailable={event.seatsAvailable}
            />
          </div>

          {actionError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-danger bg-surface px-4 py-3 text-sm font-medium text-danger"
            >
              {actionError}
            </div>
          )}

          {event.availability === 'started' ? (
            <div className="mt-5 rounded-xl border border-border bg-surface-low p-5">
              <div className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                <Lock className="h-4 w-4 text-muted" aria-hidden="true" />
                <span>Booking closed</span>
              </div>
              <p className="mt-1.5 text-sm text-muted">
                This event has already started and tickets are no longer on sale.
              </p>
            </div>
          ) : null}

          <div className="mt-5 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">Tickets</p>
                <p className="text-xs text-muted tabular-nums">
                  {event.seatsAvailable} of {event.capacity} seats available
                </p>
              </div>
              <TicketStepper
                value={clampedTickets}
                max={Math.min(event.seatsAvailable, MAX_RESERVE_TICKETS)}
                disabled={!event.bookable}
                onChange={setTickets}
              />
            </div>

            <div className="rounded-xl bg-surface-low p-4">
              <div className="flex items-center justify-between text-sm text-muted">
                <span>
                  {clampedTickets} × {formatInr(event.pricePaise)}
                </span>
                <span className="tabular-nums">{formatInr(totalPaise)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2 font-display text-base font-bold text-ink">
                <span>Total</span>
                <span className="tabular-nums">{formatInr(totalPaise)}</span>
              </div>
            </div>

            {event.bookable ? (
              <button
                type="button"
                disabled={reserveMutation.isPending}
                onClick={handlePrimaryCta}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                {user
                  ? reserveMutation.isPending
                    ? 'Reserving seats…'
                    : 'Proceed to checkout'
                  : 'Sign in to book'}
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center rounded-xl border border-border-strong bg-surface-low px-5 py-3 text-sm font-semibold text-muted opacity-80"
              >
                {getUnavailableLabel(event.availability)}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
