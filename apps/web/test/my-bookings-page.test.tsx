import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ToastProvider } from '../src/components/ui/Toast.js';
import type { BookingDto } from '../src/lib/api.js';
import { AuthProvider } from '../src/lib/auth.js';
import MyBookingsPage from '../src/pages/MyBookingsPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function makeBooking(overrides: Partial<BookingDto> = {}): BookingDto {
  return {
    id: 'bk-1',
    reference: 'TC-BK1122',
    eventId: 'ev-1',
    tickets: 2,
    unitPricePaise: 100_000,
    totalPaise: 200_000,
    status: 'confirmed',
    displayStatus: 'upcoming',
    canCancel: true,
    bookedAt: '2026-10-18T10:00:00.000Z',
    cancelledAt: null,
    event: {
      id: 'ev-1',
      code: 'TC-1',
      name: 'Riverfront Classical',
      venue: 'Tagore Hall',
      city: 'Ahmedabad',
      category: 'concert',
      startsAt: '2026-10-24T14:00:00.000Z',
      imageUrl: null,
    },
    ...overrides,
  };
}

function renderMyBookings(entry = '/my-bookings') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[entry]}>
            <Routes>
              <Route path="/my-bookings" element={<MyBookingsPage />} />
              <Route path="/events/:id" element={<div>Event Detail</div>} />
              <Route path="/" element={<div>Discover</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('MyBookingsPage', () => {
  it('My Bookings: renders tabs with counts, booking fields, and per-tab empty states without refund wording', async () => {
    const user = userEvent.setup();
    const upcomingBooking = makeBooking();

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/bookings/me', ({ request }) => {
        const view = new URL(request.url).searchParams.get('view') ?? 'upcoming';
        const counts = { upcoming: 1, past: 0, cancelled: 0 };
        return HttpResponse.json({
          items: view === 'upcoming' ? [upcomingBooking] : [],
          counts,
          page: 1,
          pageSize: 12,
          total: view === 'upcoming' ? 1 : 0,
        });
      }),
    );

    renderMyBookings();

    expect(await screen.findByText('TC-BK1122')).toBeInTheDocument();
    expect(screen.getByText('Riverfront Classical')).toBeInTheDocument();
    expect(screen.getByText(/₹2,000/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /upcoming/i })).toHaveTextContent('1');
    expect(screen.getByRole('tab', { name: /past/i })).toHaveTextContent('0');
    expect(screen.getByRole('tab', { name: /cancelled/i })).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: /cancel booking/i })).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain('refund');

    await user.click(screen.getByRole('tab', { name: /past/i }));
    expect(await screen.findByRole('heading', { name: /no past bookings/i })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /cancelled/i }));
    expect(
      await screen.findByRole('heading', { name: /no cancelled bookings/i }),
    ).toBeInTheDocument();
  });

  it('My Bookings: hides Cancel button when canCancel=false and cancels booking with success toast and tab update', async () => {
    const user = userEvent.setup();
    let cancelled = false;
    const pastNonCancelable = makeBooking({
      id: 'bk-past',
      reference: 'TC-PAST99',
      displayStatus: 'past',
      canCancel: false,
    });
    const upcomingCancelable = makeBooking();

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/bookings/me', ({ request }) => {
        const view = new URL(request.url).searchParams.get('view') ?? 'upcoming';
        const counts = cancelled
          ? { upcoming: 0, past: 1, cancelled: 1 }
          : { upcoming: 1, past: 1, cancelled: 0 };
        const items =
          view === 'upcoming'
            ? cancelled
              ? []
              : [upcomingCancelable]
            : view === 'past'
              ? [pastNonCancelable]
              : cancelled
                ? [
                    {
                      ...upcomingCancelable,
                      status: 'cancelled',
                      displayStatus: 'cancelled',
                      canCancel: false,
                    },
                  ]
                : [];
        return HttpResponse.json({ items, counts, page: 1, pageSize: 12, total: items.length });
      }),
      http.post('/api/bookings/bk-1/cancel', () => {
        cancelled = true;
        return HttpResponse.json({
          ...upcomingCancelable,
          status: 'cancelled',
          displayStatus: 'cancelled',
          canCancel: false,
          cancelledAt: '2026-10-18T12:20:00.000Z',
        });
      }),
    );

    renderMyBookings('/my-bookings?view=past');
    expect(await screen.findByText('TC-PAST99')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /upcoming/i }));
    expect(await screen.findByText('TC-BK1122')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    expect(screen.getByRole('heading', { name: /cancel this booking/i })).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain('refund');

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/cancelled/i);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /upcoming/i })).toHaveTextContent('0');
      expect(screen.getByRole('tab', { name: /cancelled/i })).toHaveTextContent('1');
    });
  });

  it('My Bookings: failure toasts for CANCEL_WINDOW_CLOSED and ALREADY_CANCELLED refresh the list', async () => {
    const user = userEvent.setup();
    let mode: 'window' | 'already' = 'window';
    let listLoads = 0;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/bookings/me', () => {
        listLoads += 1;
        return HttpResponse.json({
          items: [makeBooking()],
          counts: { upcoming: 1, past: 0, cancelled: 0 },
          page: 1,
          pageSize: 12,
          total: 1,
        });
      }),
      http.post('/api/bookings/bk-1/cancel', () =>
        HttpResponse.json(
          {
            error: {
              code: mode === 'window' ? 'CANCEL_WINDOW_CLOSED' : 'ALREADY_CANCELLED',
              message:
                mode === 'window'
                  ? 'Bookings cannot be cancelled after the event has started.'
                  : 'This booking has already been cancelled.',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderMyBookings();
    await screen.findByText('TC-BK1122');
    const loadsBefore = listLoads;

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/event has started/i);
    await waitFor(() => expect(listLoads).toBeGreaterThan(loadsBefore));
    await user.click(screen.getByRole('button', { name: /dismiss notification/i }));

    mode = 'already';
    const loadsMid = listLoads;
    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already been cancelled/i);
    await waitFor(() => expect(listLoads).toBeGreaterThan(loadsMid));
  });
});
