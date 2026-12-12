import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ToastProvider } from '../src/components/ui/Toast.js';
import type { AdminEventDto } from '../src/lib/api.js';
import { AuthProvider } from '../src/lib/auth.js';
import AdminEventsPage from '../src/pages/admin/AdminEventsPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const upcomingEvent: AdminEventDto = {
  id: 'ev-up',
  code: 'TC-UP-1',
  name: 'Upcoming Gala',
  description: '',
  venue: 'NCPA',
  city: 'Mumbai',
  category: 'concert',
  startsAt: '2026-10-25T14:00:00.000Z',
  pricePaise: 150_000,
  capacity: 100,
  seatsAvailable: 90,
  ticketsSold: 10,
  ticketsHeld: 0,
  imageUrl: null,
  isFeatured: false,
  availability: 'available',
  bookable: true,
};

const pastEvent: AdminEventDto = {
  id: 'ev-past',
  code: 'TC-PAST-1',
  name: 'Archive Comedy',
  description: '',
  venue: 'Habitat',
  city: 'Mumbai',
  category: 'comedy',
  startsAt: '2026-10-10T14:00:00.000Z',
  pricePaise: 60_000,
  capacity: 50,
  seatsAvailable: 10,
  ticketsSold: 40,
  ticketsHeld: 0,
  imageUrl: null,
  isFeatured: false,
  availability: 'started',
  bookable: false,
};

function renderAdminEvents() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/admin/events']}>
            <Routes>
              <Route path="/admin/events" element={<AdminEventsPage />} />
              <Route path="/admin" element={<div>Overview</div>} />
              <Route path="/admin/events/new" element={<div>New Event</div>} />
              <Route path="/admin/events/:id/edit" element={<div>Edit Event</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AdminEventsPage', () => {
  it('Admin events table: scope=all includes past events, disables started actions, and filters/paginates', async () => {
    const requestedUrls: string[] = [];

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
      http.get('/api/events/facets', () =>
        HttpResponse.json({
          cities: ['Mumbai', 'Pune'],
          categories: [{ value: 'concert', count: 1 }],
          priceRangePaise: { min: 60_000, max: 150_000 },
        }),
      ),
      http.get('/api/events', ({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.json({
          items: [upcomingEvent, pastEvent],
          page: 1,
          pageSize: 10,
          total: 20,
        });
      }),
    );

    renderAdminEvents();

    expect(await screen.findByText('Upcoming Gala')).toBeInTheDocument();
    expect(screen.getByText('Archive Comedy')).toBeInTheDocument();
    expect(screen.getByText(/^Past$/i)).toBeInTheDocument();
    expect(requestedUrls.some((u) => u.includes('scope=all'))).toBe(true);

    const addSeatsButtons = screen.getAllByRole('button', { name: /add seats/i });
    expect(addSeatsButtons[0]).toBeEnabled();
    expect(addSeatsButtons[1]).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/city/i), { target: { value: 'Mumbai' } });
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('city=Mumbai'))).toBe(true);
    });
  });

  it('Delete: confirm dialog succeeds when unbooked and shows specific rejection reason on bookings/holds', async () => {
    const user = userEvent.setup();
    let deleteMode: 'bookings' | 'holds' | 'ok' = 'bookings';
    let deleted = false;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
      http.get('/api/events/facets', () =>
        HttpResponse.json({
          cities: ['Mumbai'],
          categories: [],
          priceRangePaise: { min: null, max: null },
        }),
      ),
      http.get('/api/events', () =>
        HttpResponse.json({
          items: deleted ? [] : [upcomingEvent],
          page: 1,
          pageSize: 10,
          total: deleted ? 0 : 1,
        }),
      ),
      http.delete('/api/events/ev-up', () => {
        if (deleteMode === 'bookings') {
          return HttpResponse.json(
            {
              error: {
                code: 'EVENT_HAS_BOOKINGS',
                message: 'Events with existing bookings cannot be deleted.',
              },
            },
            { status: 409 },
          );
        }
        if (deleteMode === 'holds') {
          return HttpResponse.json(
            {
              error: {
                code: 'EVENT_HAS_ACTIVE_RESERVATIONS',
                message: 'Event has active ticket holds.',
                details: { retryAfterSeconds: 180 },
              },
            },
            { status: 409 },
          );
        }
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderAdminEvents();
    await screen.findByText('Upcoming Gala');

    // 1. Rejection: existing bookings
    await user.click(screen.getByRole('button', { name: /delete upcoming gala/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/existing bookings/i);
    await user.click(screen.getByRole('button', { name: /dismiss notification/i }));

    // 2. Rejection: active reservations with retry time
    deleteMode = 'holds';
    await user.click(screen.getByRole('button', { name: /delete upcoming gala/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/180/);
    await user.click(screen.getByRole('button', { name: /dismiss notification/i }));

    // 3. Success delete
    deleteMode = 'ok';
    await user.click(screen.getByRole('button', { name: /delete upcoming gala/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/deleted/i);
    await waitFor(() => {
      expect(screen.queryByText('Upcoming Gala')).not.toBeInTheDocument();
    });
  });
});
