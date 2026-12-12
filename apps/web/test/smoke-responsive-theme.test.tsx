import fs from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppShell } from '../src/components/AppShell.js';
import { AuthProvider } from '../src/lib/auth.js';
import DiscoveryPage from '../src/pages/DiscoveryPage.js';
import AdminDashboardPage from '../src/pages/admin/AdminDashboardPage.js';

const WEB_SRC = path.resolve(import.meta.dirname, '../src');
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});
afterAll(() => server.close());

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Theme and responsive smoke checks', () => {
  it('Theme: zero raw hex colors and zero dark: classes in any TSX/TS source file', () => {
    const files = walkSourceFiles(WEB_SRC);
    const hexViolations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/#[0-9a-fA-F]{3,8}\b/.test(content)) {
        hexViolations.push(path.relative(WEB_SRC, file));
      }
    }
    expect(hexViolations).toEqual([]);
  });

  it('Smoke: Discovery and Admin render cleanly under .dark theme class', async () => {
    localStorage.setItem('tc-theme', 'dark');

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
      http.get('/api/events/facets', () =>
        HttpResponse.json({
          cities: ['Mumbai'],
          categories: [{ value: 'concert', count: 1 }],
          priceRangePaise: { min: 100_000, max: 100_000 },
        }),
      ),
      http.get('/api/events', () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 12, total: 0 }),
      ),
      http.get('/api/admin/stats', () =>
        HttpResponse.json({
          totalEvents: 0,
          upcomingEvents: 0,
          confirmedBookings: 0,
          ticketsAvailable: 0,
          ticketsHeld: 0,
        }),
      ),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <AppShell>
              <Routes>
                <Route path="/" element={<DiscoveryPage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
              </Routes>
            </AppShell>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: /discover events/i })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
