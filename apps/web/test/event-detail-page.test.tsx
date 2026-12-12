import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { EventDto } from '../src/lib/api.js';
import { AuthProvider } from '../src/lib/auth.js';
import EventDetailPage from '../src/pages/EventDetailPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{`${loc.pathname}${loc.search}`}</div>;
}

function makeEvent(overrides: Partial<EventDto> = {}): EventDto {
  return {
    id: 'ev-1',
    code: 'TC-DET-1',
    name: 'Acoustic Horizon',
    description: 'An intimate evening of unplugged music.',
    venue: 'Tagore Hall',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:00:00.000Z',
    pricePaise: 120_000,
    capacity: 100,
    seatsAvailable: 15,
    imageUrl: null,
    isFeatured: false,
    availability: 'few_left',
    bookable: true,
    ...overrides,
  };
}

function renderDetail(initialEntry = '/events/ev-1', client?: QueryClient) {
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
              <Route path="/events/:id" element={<EventDetailPage />} />
              <Route path="/login" element={<LocationProbe />} />
              <Route path="/checkout/:reservationId" element={<LocationProbe />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('EventDetailPage (R2 checkout flow)', () => {
  it('Detail: loading skeleton and 404 not found state', async () => {
    let resolveEvent!: () => void;
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.get('/api/events/ev-missing', async () => {
        await new Promise<void>((resolve) => {
          resolveEvent = resolve;
        });
        return HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Event not found.' } },
          { status: 404 },
        );
      }),
    );

    renderDetail('/events/ev-missing');
    expect(screen.getByRole('status', { name: /loading event/i })).toBeInTheDocument();
    await waitFor(() => expect(typeof resolveEvent).toBe('function'));
    resolveEvent();
    expect(await screen.findByRole('heading', { name: /event not found/i })).toBeInTheDocument();
  });

  it.each([
    ['coming_soon', 'Coming soon'],
    ['sold_out', 'Sold out'],
    ['started', 'Booking closed'],
  ] as const)(
    'Detail: renders %s state with disabled stepper and unavailable message',
    async (availability, expectedCopy) => {
      server.use(
        http.get('/api/auth/me', () =>
          HttpResponse.json({
            user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
          }),
        ),
        http.get('/api/events/ev-1', () =>
          HttpResponse.json(makeEvent({ availability, bookable: false, seatsAvailable: 0 })),
        ),
      );

      renderDetail('/events/ev-1');
      expect(await screen.findByRole('heading', { name: 'Acoustic Horizon' })).toBeInTheDocument();
      expect(screen.getAllByText(new RegExp(expectedCopy, 'i')).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /increase tickets/i })).toBeDisabled();
    },
  );

  it('Detail: logged-out user clicking Sign in to book navigates to /login?next with ticket quantity preserved', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.get('/api/events/ev-1', () =>
        HttpResponse.json(makeEvent({ availability: 'available', seatsAvailable: 40 })),
      ),
    );

    renderDetail('/events/ev-1');
    await screen.findByRole('heading', { name: 'Acoustic Horizon' });
    await user.click(screen.getByRole('button', { name: /increase tickets/i }));
    await user.click(screen.getByRole('button', { name: /sign in to book/i }));

    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent(
        '/login?next=%2Fevents%2Fev-1%3Ftickets%3D2',
      );
    });
  });

  it('Detail R2: stepper caps at min(seatsAvailable, 10) and Proceed to checkout navigates to /checkout/:id', async () => {
    const user = userEvent.setup();
    let requestedTickets = 0;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/events/ev-1', () =>
        HttpResponse.json(makeEvent({ availability: 'available', seatsAvailable: 25 })),
      ),
      http.post('/api/events/ev-1/reservations', async ({ request }) => {
        const body = (await request.json()) as { tickets: number };
        requestedTickets = body.tickets;
        return HttpResponse.json(
          {
            id: 'res-77',
            eventId: 'ev-1',
            tickets: body.tickets,
            unitPricePaise: 120_000,
            totalPaise: body.tickets * 120_000,
            createdAt: '2026-10-18T12:00:00.000Z',
            expiresAt: '2026-10-18T12:08:00.000Z',
            serverNow: '2026-10-18T12:00:00.000Z',
            status: 'active',
            bookingId: null,
            event: makeEvent(),
          },
          { status: 201 },
        );
      }),
    );

    renderDetail('/events/ev-1?tickets=12');
    await screen.findByRole('heading', { name: 'Acoustic Horizon' });
    // Clamped cleanly to 10 even though 25 seats are available and ?tickets=12
    expect(screen.getByLabelText('Ticket quantity')).toHaveTextContent('10');
    expect(screen.getByRole('button', { name: /increase tickets/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /proceed to checkout/i }));

    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('/checkout/res-77');
    });
    expect(requestedTickets).toBe(10);
  });

  it('Detail reserve errors: INSUFFICIENT_SEATS, TICKET_LIMIT_EXCEEDED, RATE_LIMITED 429, EVENT_STARTED, and 401', async () => {
    const user = userEvent.setup();
    let mode: 'insufficient' | 'limit' | 'rate_limited' | 'started' | 'unauth' = 'insufficient';
    let seatsNow = 5;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/events/ev-1', () =>
        HttpResponse.json(
          makeEvent({
            seatsAvailable: seatsNow,
            availability: mode === 'started' ? 'started' : 'few_left',
            bookable: mode !== 'started',
          }),
        ),
      ),
      http.post('/api/events/ev-1/reservations', () => {
        if (mode === 'insufficient') {
          seatsNow = 2;
          return HttpResponse.json(
            {
              error: {
                code: 'INSUFFICIENT_SEATS',
                message: 'Only 2 seats remaining.',
                details: { available: 2 },
              },
            },
            { status: 409 },
          );
        }
        if (mode === 'limit') {
          return HttpResponse.json(
            {
              error: {
                code: 'TICKET_LIMIT_EXCEEDED',
                message: 'Max 10 tickets per reservation.',
                details: { max: 10 },
              },
            },
            { status: 409 },
          );
        }
        if (mode === 'rate_limited') {
          return HttpResponse.json(
            {
              error: {
                code: 'RATE_LIMITED',
                message: 'Maximum active holds reached.',
                details: { retryAfterSeconds: 95 },
              },
            },
            { status: 429 },
          );
        }
        if (mode === 'started') {
          return HttpResponse.json(
            { error: { code: 'EVENT_STARTED', message: 'This event has already started.' } },
            { status: 409 },
          );
        }
        return HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Session expired.' } },
          { status: 401 },
        );
      }),
    );

    const first = renderDetail('/events/ev-1?tickets=4');
    await screen.findByRole('heading', { name: 'Acoustic Horizon' });

    await user.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/only 2 seats remaining/i);
    await waitFor(() => {
      expect(screen.getByLabelText('Ticket quantity')).toHaveTextContent('2');
    });

    mode = 'limit';
    await user.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/10/);

    mode = 'rate_limited';
    await user.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/95/);

    mode = 'started';
    await user.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(await screen.findByRole('button', { name: /booking closed/i })).toBeDisabled();

    first.unmount();

    mode = 'unauth';
    seatsNow = 5;
    renderDetail('/events/ev-1?tickets=1');
    await user.click(await screen.findByRole('button', { name: /proceed to checkout/i }));
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent(
        '/login?next=%2Fevents%2Fev-1%3Ftickets%3D1',
      );
    });
  });
});
