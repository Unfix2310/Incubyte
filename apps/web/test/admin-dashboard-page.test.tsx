import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/lib/auth.js';
import AdminDashboardPage from '../src/pages/admin/AdminDashboardPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderAdminDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/events" element={<div>Admin Events</div>} />
            <Route path="/admin/events/new" element={<div>New Event</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AdminDashboardPage', () => {
  it('Admin dashboard: renders stats cards and upcoming events table', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
      http.get('/api/admin/stats', () =>
        HttpResponse.json({
          totalEvents: 8,
          upcomingEvents: 5,
          confirmedBookings: 42,
          ticketsAvailable: 310,
          ticketsHeld: 0,
        }),
      ),
      http.get('/api/events', () =>
        HttpResponse.json({
          items: [
            {
              id: 'ev-1',
              code: 'TC-ADM-1',
              name: 'Design Systems Summit',
              description: '',
              venue: 'Nehru Centre',
              city: 'Mumbai',
              category: 'conference',
              startsAt: '2026-10-25T10:00:00.000Z',
              pricePaise: 150_000,
              capacity: 200,
              seatsAvailable: 140,
              imageUrl: null,
              isFeatured: true,
              availability: 'available',
              bookable: true,
            },
          ],
          page: 1,
          pageSize: 5,
          total: 1,
        }),
      ),
    );

    renderAdminDashboard();

    expect(await screen.findByText('8')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('310')).toBeInTheDocument();
    expect(screen.getByText('Design Systems Summit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /manage events/i })).toHaveAttribute(
      'href',
      '/admin/events',
    );
  });
});
