import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ForbiddenPage,
  NotFoundPage,
  RequireAdmin,
  RequireAuth,
  safeNextPath,
} from '../src/components/RouteGuards.js';
import { AuthProvider } from '../src/lib/auth.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function LoginProbe() {
  const loc = useLocation();
  return <div data-testid="login-probe">{`${loc.pathname}${loc.search}`}</div>;
}

function renderRoutes(initialEntry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginProbe />} />
            <Route element={<RequireAuth />}>
              <Route path="/my-bookings" element={<div>My Bookings Secret</div>} />
            </Route>
            <Route element={<RequireAdmin />}>
              <Route path="/admin/events" element={<div>Admin Events Secret</div>} />
            </Route>
            <Route path="/403" element={<ForbiddenPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('RouteGuards', () => {
  it('safeNextPath allows internal relative paths and rejects external URLs', () => {
    expect(safeNextPath('/events/123?tickets=2')).toBe('/events/123?tickets=2');
    expect(safeNextPath('https://evil.com')).toBe('/');
    expect(safeNextPath('//evil.com/phish')).toBe('/');
    expect(safeNextPath(null)).toBe('/');
  });

  it('RequireAuth redirects unauthenticated users to /login?next=<encoded original url>', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Not signed in.' } },
          { status: 401 },
        ),
      ),
    );

    renderRoutes('/my-bookings?view=past');

    await waitFor(() => {
      expect(screen.getByTestId('login-probe')).toHaveTextContent(
        '/login?next=%2Fmy-bookings%3Fview%3Dpast',
      );
    });
  });

  it('RequireAdmin shows 403 for regular users and allows admins', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Regular User', email: 'u@example.com', role: 'user' },
        }),
      ),
    );

    renderRoutes('/admin/events');

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /403|access denied|forbidden/i }),
      ).toBeInTheDocument();
    });

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Admin User', email: 'a@example.com', role: 'admin' },
        }),
      ),
    );

    renderRoutes('/admin/events');

    await waitFor(() => {
      expect(screen.getByText('Admin Events Secret')).toBeInTheDocument();
    });
  });

  it('NotFoundPage renders 404 heading and link back home', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Not signed in.' } },
          { status: 401 },
        ),
      ),
    );

    renderRoutes('/non-existent-route');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /404|not found/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /discover|home|events/i })).toHaveAttribute(
      'href',
      '/',
    );
  });
});
