import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { AuthProvider } from '../src/lib/auth.js';
import AdminEventFormPage from '../src/pages/admin/AdminEventFormPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderEventForm(entry = '/admin/events/new') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[entry]}>
            <Routes>
              <Route path="/admin/events/new" element={<AdminEventFormPage />} />
              <Route path="/admin/events/:id/edit" element={<AdminEventFormPage />} />
              <Route path="/admin/events" element={<div>Admin Events List</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AdminEventFormPage', () => {
  it('EventForm: validates past date, invalid price, capacity, non-https imageUrl, and handles EVENT_CODE_TAKEN', async () => {
    const user = userEvent.setup();
    const captured: { post?: Record<string, unknown> } = {};

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
      http.get('/api/events/facets', () =>
        HttpResponse.json({
          cities: ['Ahmedabad', 'Mumbai'],
          categories: [],
          priceRangePaise: { min: null, max: null },
        }),
      ),
      http.post('/api/events', async ({ request }) => {
        captured.post = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { error: { code: 'EVENT_CODE_TAKEN', message: 'Code "TC-DUP" is already taken.' } },
          { status: 409 },
        );
      }),
    );

    renderEventForm('/admin/events/new');

    expect(await screen.findByLabelText(/event code/i)).toBeInTheDocument();
    // City datalist populated from facets
    await waitFor(() => {
      const cityList = document.getElementById('admin-city-datalist');
      expect(cityList?.querySelectorAll('option').length).toBe(2);
    });

    // Invalid inputs
    await user.type(screen.getByLabelText(/event code/i), 'tc-dup');
    await user.type(screen.getByLabelText(/event name/i), 'Test Event');
    await user.type(screen.getByLabelText(/venue/i), 'Hall 1');
    await user.type(screen.getByLabelText(/^city$/i), 'Mumbai');
    fireEvent.change(screen.getByLabelText(/^date/i), { target: { value: '2020-01-01' } });
    fireEvent.change(screen.getByLabelText(/^time/i), { target: { value: '19:30' } });
    await user.clear(screen.getByLabelText(/price/i));
    await user.type(screen.getByLabelText(/price/i), '0');
    await user.clear(screen.getByLabelText(/capacity/i));
    await user.type(screen.getByLabelText(/capacity/i), '-5');
    await user.type(screen.getByLabelText(/image url/i), 'http://insecure.example.com/img.png');

    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(await screen.findByText(/must be in the future/i)).toBeInTheDocument();
    expect(screen.getByText(/price must be between/i)).toBeInTheDocument();
    expect(screen.getByText(/capacity must be/i)).toBeInTheDocument();
    expect(screen.getByText(/must be a valid https:\/\//i)).toBeInTheDocument();

    // Fix client errors and trigger 409 EVENT_CODE_TAKEN
    fireEvent.change(screen.getByLabelText(/^date/i), { target: { value: '2099-10-20' } });
    await user.clear(screen.getByLabelText(/price/i));
    await user.type(screen.getByLabelText(/price/i), '1250.50');
    await user.clear(screen.getByLabelText(/capacity/i));
    await user.type(screen.getByLabelText(/capacity/i), '120');
    await user.clear(screen.getByLabelText(/image url/i));
    await user.type(screen.getByLabelText(/image url/i), 'https://cdn.example.com/ok.jpg');
    await user.click(screen.getByLabelText(/featured/i));

    await user.click(screen.getByRole('button', { name: /create event/i }));

    await waitFor(() => expect(captured.post).toBeDefined());
    expect(captured.post?.['pricePaise']).toBe(125050);
    expect(captured.post?.['startsAt']).toBe('2099-10-20T19:30:00+05:30');
    expect(captured.post?.['isFeatured']).toBe(true);
    expect(await screen.findByRole('alert')).toHaveTextContent(/already taken/i);
  });

  it('EventForm: edit loads existing IST values and saves PUT with toast', async () => {
    const user = userEvent.setup();
    const captured: { put?: Record<string, unknown> } = {};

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
      http.get('/api/events/ev-edit', () =>
        HttpResponse.json({
          id: 'ev-edit',
          code: 'TC-EDIT-1',
          name: 'Original Show',
          description: 'Acoustic live.',
          venue: 'NCPA',
          city: 'Mumbai',
          category: 'concert',
          // 2099-11-15T19:30:00+05:30 === 2099-11-15T14:00:00.000Z
          startsAt: '2099-11-15T14:00:00.000Z',
          pricePaise: 150_000,
          capacity: 200,
          seatsAvailable: 190,
          imageUrl: 'https://cdn.example.com/show.jpg',
          isFeatured: false,
          availability: 'available',
          bookable: true,
        }),
      ),
      http.put('/api/events/ev-edit', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        captured.put = body;
        return HttpResponse.json({
          id: 'ev-edit',
          code: 'TC-EDIT-1',
          name: body['name'],
        });
      }),
    );

    renderEventForm('/admin/events/ev-edit/edit');

    expect(await screen.findByDisplayValue('Original Show')).toBeInTheDocument();
    expect(screen.getByDisplayValue('TC-EDIT-1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2099-11-15')).toBeInTheDocument();
    expect(screen.getByDisplayValue('19:30')).toBeInTheDocument();
    expect(screen.getByDisplayValue('1500')).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/event name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Updated Show');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(captured.put?.['name']).toBe('Updated Show'));
    expect(await screen.findByRole('status')).toHaveTextContent(/saved/i);
    expect(await screen.findByText('Admin Events List')).toBeInTheDocument();
  });

  it('EventForm: edit loads seeded local /images/events/*.webp path and saves PUT without validation error', async () => {
    const user = userEvent.setup();
    const captured: { put?: Record<string, unknown> } = {};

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
      http.get('/api/events/ev-seeded', () =>
        HttpResponse.json({
          id: 'ev-seeded',
          code: 'TC-CON-201',
          name: 'Monsoon Acoustic Gala',
          description: 'Candlelit showcase.',
          venue: 'NCPA Tata Theatre',
          city: 'Mumbai',
          category: 'concert',
          startsAt: '2099-11-15T14:00:00.000Z',
          pricePaise: 150_000,
          capacity: 120,
          seatsAvailable: 118,
          imageUrl: '/images/events/monsoon-acoustic-gala.webp',
          isFeatured: true,
          availability: 'available',
          bookable: true,
        }),
      ),
      http.put('/api/events/ev-seeded', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        captured.put = body;
        return HttpResponse.json({
          id: 'ev-seeded',
          code: 'TC-CON-201',
          name: body['name'],
          imageUrl: body['imageUrl'],
        });
      }),
    );

    renderEventForm('/admin/events/ev-seeded/edit');

    expect(
      await screen.findByDisplayValue('/images/events/monsoon-acoustic-gala.webp'),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/event name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Monsoon Acoustic Gala Encore');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(captured.put?.['name']).toBe('Monsoon Acoustic Gala Encore'));
    expect(captured.put?.['imageUrl']).toBe('/images/events/monsoon-acoustic-gala.webp');
    expect(await screen.findByRole('status')).toHaveTextContent(/saved/i);
  });
});
