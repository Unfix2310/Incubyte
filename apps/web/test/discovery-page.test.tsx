import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventDto, EventFacetsResponse } from '../src/lib/api.js';
import { AuthProvider } from '../src/lib/auth.js';
import DiscoveryPage from '../src/pages/DiscoveryPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const sampleEvents: EventDto[] = [
  {
    id: 'ev-1',
    code: 'TC-1',
    name: 'Midnight Indie Dusk',
    description: 'Featured concert at Sabarmati.',
    venue: 'Riverfront Amphitheatre',
    city: 'Ahmedabad',
    category: 'concert',
    startsAt: '2026-10-20T14:00:00.000Z',
    pricePaise: 150_000,
    capacity: 100,
    seatsAvailable: 45,
    imageUrl: null,
    isFeatured: true,
    availability: 'available',
    bookable: true,
  },
  {
    id: 'ev-2',
    code: 'TC-2',
    name: 'Standup Live',
    description: 'Clean comedy night.',
    venue: 'Habitat',
    city: 'Mumbai',
    category: 'comedy',
    startsAt: '2026-10-21T15:00:00.000Z',
    pricePaise: 75_000,
    capacity: 60,
    seatsAvailable: 12,
    imageUrl: null,
    isFeatured: false,
    availability: 'few_left',
    bookable: true,
  },
];

const sampleFacets: EventFacetsResponse = {
  cities: ['Ahmedabad', 'Mumbai'],
  categories: [
    { value: 'concert', count: 1 },
    { value: 'comedy', count: 1 },
  ],
  priceRangePaise: { min: 75_000, max: 150_000 },
};

function renderDiscovery(initialEntry = '/') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/" element={<DiscoveryPage />} />
            <Route path="/events/:id" element={<div>Detail View</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('DiscoveryPage', () => {
  beforeEach(() => {
    localStorage.clear();
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.get('/api/events/facets', () => HttpResponse.json(sampleFacets)),
    );
  });

  it('Discovery: shows loading skeleton, renders featured hero and cards, and hides hero when filtered', async () => {
    let resolveList!: () => void;
    server.use(
      http.get('/api/events', async ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('featured') === 'true') {
          return HttpResponse.json({ items: [sampleEvents[0]], page: 1, pageSize: 1, total: 1 });
        }
        if (url.searchParams.get('category') === 'comedy') {
          return HttpResponse.json({ items: [sampleEvents[1]], page: 1, pageSize: 12, total: 1 });
        }
        await new Promise<void>((resolve) => {
          resolveList = resolve;
        });
        return HttpResponse.json({ items: sampleEvents, page: 1, pageSize: 12, total: 2 });
      }),
    );

    renderDiscovery();

    expect(screen.getByRole('status', { name: /loading events/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(typeof resolveList).toBe('function');
    });
    resolveList();

    expect(await screen.findByLabelText(/featured event/i)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Standup Live' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /comedy/i }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/featured event/i)).not.toBeInTheDocument();
    });
  });

  it('Discovery: shows empty state with Clear filters button and error state with retry', async () => {
    let failOnce = true;
    server.use(
      http.get('/api/events', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('featured') === 'true') {
          return HttpResponse.json({ items: [], page: 1, pageSize: 1, total: 0 });
        }
        if (failOnce) {
          failOnce = false;
          return HttpResponse.json(
            { error: { code: 'INTERNAL_ERROR', message: 'DB hiccup' } },
            { status: 500 },
          );
        }
        if (url.searchParams.get('city') === 'Pune') {
          return HttpResponse.json({ items: [], page: 1, pageSize: 12, total: 0 });
        }
        return HttpResponse.json({ items: sampleEvents, page: 1, pageSize: 12, total: 2 });
      }),
    );

    renderDiscovery('/?city=Pune');

    expect(await screen.findByRole('alert')).toHaveTextContent(/db hiccup/i);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByRole('heading', { name: /no events match/i })).toBeInTheDocument();
    const clearButtons = screen.getAllByRole('button', { name: /clear filters/i });
    fireEvent.click(clearButtons[clearButtons.length - 1]!);

    expect(await screen.findByRole('heading', { name: 'Standup Live' })).toBeInTheDocument();
  });

  it('Discovery: paginates results and remembers preferred city across visits without crashing when storage throws', async () => {
    const requestedPages: string[] = [];
    const requestedCities: string[] = [];

    server.use(
      http.get('/api/events', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('featured') === 'true') {
          return HttpResponse.json({ items: [], page: 1, pageSize: 1, total: 0 });
        }
        requestedPages.push(url.searchParams.get('page') ?? '1');
        requestedCities.push(url.searchParams.get('city') ?? '');
        return HttpResponse.json({
          items: sampleEvents,
          page: Number(url.searchParams.get('page') ?? '1'),
          pageSize: 12,
          total: 24,
        });
      }),
    );

    const first = renderDiscovery('/');
    await screen.findByRole('heading', { name: 'Standup Live' });

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => {
      expect(requestedPages).toContain('2');
    });

    fireEvent.change(screen.getByLabelText(/city/i), { target: { value: 'Mumbai' } });
    expect(localStorage.getItem('tc-city')).toBe('Mumbai');
    first.unmount();

    // Revisit '/': preferred city applied automatically
    const second = renderDiscovery('/');
    await waitFor(() => {
      expect(requestedCities).toContain('Mumbai');
    });
    second.unmount();

    // Blocked storage does not crash
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    try {
      renderDiscovery('/');
      expect(await screen.findByRole('heading', { name: 'Standup Live' })).toBeInTheDocument();
    } finally {
      getItemSpy.mockRestore();
    }
  });

  it('Discovery: focus refetch updates availability labels', async () => {
    let callCount = 0;
    server.use(
      http.get('/api/events', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('featured') === 'true') {
          return HttpResponse.json({ items: [], page: 1, pageSize: 1, total: 0 });
        }
        callCount += 1;
        return HttpResponse.json({
          items: [
            {
              ...sampleEvents[1],
              seatsAvailable: callCount === 1 ? 12 : 2,
              availability: callCount === 1 ? 'available' : 'few_left',
            },
          ],
          page: 1,
          pageSize: 12,
          total: 1,
        });
      }),
    );

    renderDiscovery('/');
    expect(await screen.findByText(/12 seats left/i)).toBeInTheDocument();

    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText(/only 2 left/i)).toBeInTheDocument();
  });
});
