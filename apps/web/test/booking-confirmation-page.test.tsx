import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/lib/auth.js';
import BookingConfirmationPage from '../src/pages/BookingConfirmationPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderConfirmation(entry = '/bookings/bk-1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/bookings/:id" element={<BookingConfirmationPage />} />
            <Route path="/my-bookings" element={<div>My Bookings</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('BookingConfirmationPage', () => {
  it('Confirmation page: fetches GET /api/bookings/:id and renders reference, event, tickets and Total', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/bookings/bk-1', () =>
        HttpResponse.json({
          id: 'bk-1',
          reference: 'TC-99XY22',
          eventId: 'ev-1',
          tickets: 3,
          unitPricePaise: 100_000,
          totalPaise: 300_000,
          status: 'confirmed',
          displayStatus: 'upcoming',
          canCancel: true,
          bookedAt: '2026-10-18T12:15:00.000Z',
          cancelledAt: null,
          event: {
            id: 'ev-1',
            code: 'TC-EV-1',
            name: 'Autumn Symphony',
            venue: 'NCPA',
            city: 'Mumbai',
            category: 'concert',
            startsAt: '2026-10-22T14:00:00.000Z',
            imageUrl: null,
          },
        }),
      ),
    );

    renderConfirmation('/bookings/bk-1');

    expect(await screen.findByText('TC-99XY22')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /autumn symphony/i })).toBeInTheDocument();
    expect(screen.getByText(/NCPA, Mumbai/)).toBeInTheDocument();
    expect(screen.getByText(/^3$/)).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText(/₹3,000/)).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain('refund');
    expect(screen.getByRole('link', { name: /my bookings/i })).toHaveAttribute(
      'href',
      '/my-bookings',
    );
  });

  it("Confirmation page: 404 for missing or another user's booking renders not-found state", async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'a@b.com', role: 'user' },
        }),
      ),
      http.get('/api/bookings/bk-other', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Booking not found.' } },
          { status: 404 },
        ),
      ),
    );

    renderConfirmation('/bookings/bk-other');

    expect(await screen.findByRole('heading', { name: /booking not found/i })).toBeInTheDocument();
  });
});
