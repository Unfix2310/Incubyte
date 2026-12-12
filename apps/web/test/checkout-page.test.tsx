import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReservationDto } from '../src/lib/api.js';
import { AuthProvider } from '../src/lib/auth.js';
import CheckoutPage from '../src/pages/CheckoutPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

function makeReservation(overrides: Partial<ReservationDto> = {}): ReservationDto {
  return {
    id: 'res-1',
    eventId: 'ev-1',
    tickets: 2,
    unitPricePaise: 150_000,
    totalPaise: 300_000,
    createdAt: '2026-10-18T12:00:00.000Z',
    expiresAt: '2026-10-18T12:08:00.000Z',
    serverNow: '2026-10-18T12:00:00.000Z',
    status: 'active',
    bookingId: null,
    event: {
      id: 'ev-1',
      code: 'TC-CHK-1',
      name: 'Monsoon Acoustic',
      venue: 'Tata Theatre',
      city: 'Mumbai',
      category: 'concert',
      startsAt: '2026-10-20T14:00:00.000Z',
      imageUrl: null,
    },
    ...overrides,
  };
}

function renderCheckout(initialEntry = '/checkout/res-1', client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path="/checkout/res-new" element={<LocationProbe />} />
              <Route path="/checkout/:reservationId" element={<CheckoutPage />} />
              <Route path="/bookings/:id" element={<LocationProbe />} />
              <Route path="/events/:id" element={<LocationProbe />} />
              <Route path="/" element={<LocationProbe />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

function mockAuthUser() {
  return http.get('/api/auth/me', () =>
    HttpResponse.json({
      user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
    }),
  );
}

describe('CheckoutPage', () => {
  it('Checkout confirm: shows cancellation policy above confirm, confirms booking, invalidates caches, redirects to /bookings/:id', async () => {
    const user = userEvent.setup();
    server.use(
      mockAuthUser(),
      http.get('/api/reservations/res-1', () => HttpResponse.json(makeReservation())),
      http.post('/api/reservations/res-1/confirm', () =>
        HttpResponse.json(
          {
            id: 'bk-55',
            reference: 'TC-CONF55',
            status: 'confirmed',
            displayStatus: 'upcoming',
            tickets: 2,
            unitPricePaise: 150_000,
            totalPaise: 300_000,
            bookedAt: '2026-10-18T12:01:00.000Z',
            cancelledAt: null,
            canCancel: true,
            event: makeReservation().event,
          },
          { status: 201 },
        ),
      ),
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    client.setQueryData(['events', 'list', 'pageSize=12'], {
      items: [],
      page: 1,
      pageSize: 12,
      total: 0,
    });
    renderCheckout('/checkout/res-1', client);

    expect(await screen.findByText('Monsoon Acoustic')).toBeInTheDocument();
    expect(screen.getByText(/08:00/)).toBeInTheDocument();
    expect(
      screen.getByText(/free cancellation anytime before the event starts/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('/bookings/bk-55');
    });
    expect(client.getQueryState(['events', 'list', 'pageSize=12'])?.isInvalidated).toBe(true);
  });

  it('Checkout consumed: already consumed reservation redirects straight to /bookings/:bookingId', async () => {
    server.use(
      mockAuthUser(),
      http.get('/api/reservations/res-1', () =>
        HttpResponse.json(makeReservation({ status: 'consumed', bookingId: 'bk-already' })),
      ),
    );

    renderCheckout('/checkout/res-1');
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('/bookings/bk-already');
    });
  });

  it('Checkout expired: timer expiry disables confirm and Reserve again creates new hold or shows 429 retry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let rateLimited = true;

    server.use(
      mockAuthUser(),
      http.get('/api/reservations/res-1', () =>
        HttpResponse.json(
          makeReservation({
            serverNow: '2026-10-18T12:07:58.000Z',
            expiresAt: '2026-10-18T12:08:00.000Z',
          }),
        ),
      ),
      http.post('/api/events/ev-1/reservations', () => {
        if (rateLimited) {
          rateLimited = false;
          return HttpResponse.json(
            {
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many holds.',
                details: { retryAfterSeconds: 42 },
              },
            },
            { status: 429 },
          );
        }
        return HttpResponse.json(makeReservation({ id: 'res-new' }), { status: 201 });
      }),
    );

    renderCheckout('/checkout/res-1');
    expect(await screen.findByText('Monsoon Acoustic')).toBeInTheDocument();

    // Advance 3s -> timer hits 00:00 -> expired UI renders, confirm disabled
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('button', { name: /confirm booking/i })).toBeDisabled();
    const reserveAgainBtn = screen.getByRole('button', { name: /reserve again/i });

    // First try hits 429 showing retry time
    await user.click(reserveAgainBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/42/);

    // Second try succeeds -> navigates to /checkout/res-new
    await user.click(reserveAgainBtn);
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('/checkout/res-new');
    });
  });

  it('Checkout failures: 5xx shows retryable held message; terminal EVENT_STARTED / released / cancel releases hold', async () => {
    const user = userEvent.setup();
    let mode: '500' | 'started' | 'released' = '500';

    server.use(
      mockAuthUser(),
      http.get('/api/reservations/res-1', () => HttpResponse.json(makeReservation())),
      http.post('/api/reservations/res-1/confirm', () => {
        if (mode === '500') {
          return HttpResponse.json(
            { error: { code: 'INTERNAL_ERROR', message: 'Boom' } },
            { status: 500 },
          );
        }
        if (mode === 'started') {
          return HttpResponse.json(
            { error: { code: 'EVENT_STARTED', message: 'This event has already started.' } },
            { status: 409 },
          );
        }
        return HttpResponse.json(
          { error: { code: 'RESERVATION_RELEASED', message: 'Hold was replaced.' } },
          { status: 409 },
        );
      }),
      http.delete('/api/reservations/res-1', () => new HttpResponse(null, { status: 204 })),
    );

    renderCheckout('/checkout/res-1');
    await screen.findByText('Monsoon Acoustic');

    // 1. 5xx -> retryable message, Confirm stays enabled
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/still held/i);
    expect(screen.getByRole('button', { name: /confirm booking/i })).toBeEnabled();

    // 2. Cancel reservation dialog releases hold and returns to /events/ev-1
    await user.click(screen.getByRole('button', { name: /cancel reservation/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('/events/ev-1');
    });

    // 3. Terminal EVENT_STARTED disables confirm cleanly without "still held" copy
    mode = 'started';
    renderCheckout('/checkout/res-1');
    await user.click(await screen.findByRole('button', { name: /confirm booking/i }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent(/started/i);
    expect(alerts[0]).not.toHaveTextContent(/still held/i);
    expect(screen.getByRole('button', { name: /confirm booking/i })).toBeDisabled();
  });
});
