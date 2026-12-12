import { EVENT_CATEGORY_LABELS } from '@ticketcraft/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  MapPin,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { CountdownTimer } from '../components/CountdownTimer.js';
import { EventImage } from '../components/EventImage.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { ErrorState } from '../components/ui/StateBlocks.js';
import { ApiError, apiFetch, type BookingDto, type ReservationDto } from '../lib/api.js';
import { formatInr, formatIstTimestamp } from '../lib/format.js';

export default function CheckoutPage(): ReactNode {
  const { reservationId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [localExpired, setLocalExpired] = useState(false);
  const [terminalError, setTerminalError] = useState<string | null>(null);
  const [retryableError, setRetryableError] = useState<string | null>(null);
  const [reserveError, setReserveError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  useEffect(() => {
    setLocalExpired(false);
    setTerminalError(null);
    setRetryableError(null);
    setReserveError(null);
    setCancelOpen(false);
  }, [reservationId]);

  const reservationQuery = useQuery({
    queryKey: ['reservation', reservationId],
    queryFn: () =>
      apiFetch<ReservationDto>(`/api/reservations/${encodeURIComponent(reservationId)}`),
    enabled: Boolean(reservationId),
    refetchOnWindowFocus: true,
  });

  const confirmMutation = useMutation({
    mutationFn: () =>
      apiFetch<BookingDto>(`/api/reservations/${encodeURIComponent(reservationId)}/confirm`, {
        method: 'POST',
      }),
    onSuccess: async (booking) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      void navigate(`/bookings/${booking.id}`, { replace: true });
    },
    onError: (err) => {
      setRetryableError(null);
      if (err instanceof ApiError) {
        if (err.status === 0 || err.status >= 500) {
          setRetryableError('Your tickets are still held, try again.');
          return;
        }
        if (err.code === 'RESERVATION_EXPIRED') {
          setLocalExpired(true);
          return;
        }
        if (
          err.code === 'EVENT_STARTED' ||
          err.code === 'RESERVATION_RELEASED' ||
          err.status === 404
        ) {
          setTerminalError(err.message);
          return;
        }
        setTerminalError(err.message);
      } else {
        setRetryableError('Your tickets are still held, try again.');
      }
    },
  });

  const reserveAgainMutation = useMutation({
    mutationFn: (res: ReservationDto) =>
      apiFetch<ReservationDto>(`/api/events/${encodeURIComponent(res.eventId)}/reservations`, {
        method: 'POST',
        body: JSON.stringify({ tickets: res.tickets }),
      }),
    onSuccess: async (nextRes) => {
      setReserveError(null);
      setLocalExpired(false);
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      void navigate(`/checkout/${nextRes.id}`, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const details = err.details as { retryAfterSeconds?: number } | undefined;
        if (err.code === 'RATE_LIMITED' && typeof details?.retryAfterSeconds === 'number') {
          setReserveError(`${err.message} Retry in ${details.retryAfterSeconds} seconds.`);
          return;
        }
        setReserveError(err.message);
      } else {
        setReserveError('Unable to create a new reservation. Please try again.');
      }
    },
  });

  const releaseMutation = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/api/reservations/${encodeURIComponent(reservationId)}`, {
        method: 'DELETE',
      }),
    onSuccess: async () => {
      setCancelOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      const targetEventId = reservationQuery.data?.eventId;
      void navigate(targetEventId ? `/events/${targetEventId}` : '/', { replace: true });
    },
  });

  if (reservationQuery.isLoading) {
    return (
      <div role="status" aria-label="Loading checkout" className="mx-auto max-w-4xl space-y-6">
        <div className="h-6 w-40 animate-pulse rounded bg-surface-high" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl bg-surface-high lg:col-span-7" />
          <div className="h-72 animate-pulse rounded-2xl bg-surface-high lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (reservationQuery.isError) {
    const err = reservationQuery.error;
    if (err instanceof ApiError && err.status === 404) {
      return (
        <section className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-8 text-center">
          <XCircle className="mx-auto h-10 w-10 text-danger" aria-hidden="true" />
          <h1 className="mt-4 font-display text-2xl font-bold text-ink">Reservation unavailable</h1>
          <p className="mt-2 text-sm text-muted">
            This checkout hold no longer exists or belongs to another account.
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
        title="Could not load checkout"
        message={err instanceof ApiError ? err.message : 'Unable to reach the server.'}
        onRetry={() => void reservationQuery.refetch()}
      />
    );
  }

  const reservation = reservationQuery.data;
  if (!reservation) return null;

  if (reservation.status === 'consumed' && reservation.bookingId) {
    return <Navigate to={`/bookings/${reservation.bookingId}`} replace />;
  }

  const isReleased = reservation.status === 'released';
  const isExpired = localExpired || reservation.status === 'expired';
  const isTerminal = isReleased || terminalError !== null;
  const canConfirm = !isExpired && !isTerminal;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to={`/events/${reservation.eventId}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to event
        </Link>

        {!isTerminal && (
          <CountdownTimer
            expiresAt={reservation.expiresAt}
            serverNow={reservation.serverNow}
            onExpire={() => setLocalExpired(true)}
            onVisibilityResync={() => void reservationQuery.refetch()}
          />
        )}
      </div>

      <header>
        <p className="text-xs font-semibold tracking-wide text-accent-text uppercase">
          Checkout hold
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink">
          Complete your booking
        </h1>
      </header>

      {isExpired && !isTerminal && (
        <div
          role="region"
          aria-label="Reservation expired"
          className="flex flex-col gap-3 rounded-2xl border border-danger bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ink">Your reservation has expired</p>
              <p className="text-sm text-muted">
                Held seats have been released back to the event. Reserve again to start a fresh
                hold.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={reserveAgainMutation.isPending}
            onClick={() => reserveAgainMutation.mutate(reservation)}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {reserveAgainMutation.isPending ? 'Reserving…' : 'Reserve again'}
          </button>
        </div>
      )}

      {reserveError && (
        <div
          role="alert"
          className="rounded-xl border border-danger bg-surface px-4 py-3 text-sm font-medium text-danger"
        >
          {reserveError}
        </div>
      )}

      {isTerminal && (
        <div
          role="alert"
          className="rounded-2xl border border-danger bg-surface p-5 text-sm text-danger"
        >
          <p className="font-semibold">
            {terminalError ?? 'This reservation was released or replaced by a newer hold.'}
          </p>
          <div className="mt-3">
            <Link
              to={`/events/${reservation.eventId}`}
              className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              Return to event
            </Link>
          </div>
        </div>
      )}

      {retryableError && !isExpired && !isTerminal && (
        <div
          role="alert"
          className="rounded-xl border border-warning bg-surface px-4 py-3 text-sm font-medium text-warning"
        >
          {retryableError}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-border bg-surface p-6 lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-border">
            <EventImage
              src={reservation.event.imageUrl}
              category={reservation.event.category}
              alt={reservation.event.name}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold tracking-wide text-accent-text uppercase">
              {EVENT_CATEGORY_LABELS[reservation.event.category]}
            </span>
            <span className="text-muted">Code: {reservation.event.code}</span>
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold text-ink">
            {reservation.event.name}
          </h2>
          <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm text-muted">
            <li className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent-text" aria-hidden="true" />
              <span className="text-ink tabular-nums">
                {formatIstTimestamp(reservation.event.startsAt)}
              </span>
            </li>
            <li className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-accent-text" aria-hidden="true" />
              <span className="text-ink">
                {reservation.event.venue}, {reservation.event.city}
              </span>
            </li>
          </ul>
        </section>

        <aside className="space-y-4 rounded-2xl border border-border bg-surface p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-ink">Order summary</h2>
          <dl className="space-y-2 rounded-xl bg-surface-low p-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">
                {reservation.tickets} × {formatInr(reservation.unitPricePaise)}
              </dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatInr(reservation.totalPaise)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-border pt-2 font-display text-base font-bold text-ink">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(reservation.totalPaise)}</dd>
            </div>
          </dl>

          <p className="text-xs text-muted">Free cancellation anytime before the event starts.</p>

          <button
            type="button"
            disabled={!canConfirm || confirmMutation.isPending}
            onClick={() => confirmMutation.mutate()}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {confirmMutation.isPending ? 'Confirming…' : 'Confirm booking'}
          </button>

          {!isTerminal && (
            <button
              type="button"
              disabled={releaseMutation.isPending}
              onClick={() => setCancelOpen(true)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-muted hover:bg-surface-low hover:text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              Cancel reservation
            </button>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Release held seats?"
        description="Cancelling this reservation immediately returns your held seats back to the event."
        confirmLabel="Confirm cancellation"
        cancelLabel="Keep hold"
        busy={releaseMutation.isPending}
        tone="danger"
        onClose={() => setCancelOpen(false)}
        onConfirm={() => releaseMutation.mutate()}
      />
    </div>
  );
}
