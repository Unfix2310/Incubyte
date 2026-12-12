import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppShell } from '../src/components/AppShell.js';
import { AuthProvider } from '../src/lib/auth.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderShell() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter>
          <AppShell>
            <div>Body content</div>
          </AppShell>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AppShell', () => {
  it('AppShell: shows Sign in, My Bookings, and ThemeToggle when signed out, with no Admin link', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
    );

    renderShell();

    expect(await screen.findByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /my bookings/i })).toHaveAttribute(
      'href',
      '/my-bookings',
    );
    expect(screen.getByRole('button', { name: /theme/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('AppShell: shows user avatar menu with Sign out for regular users and hides Admin link', async () => {
    const user = userEvent.setup();
    let loggedOut = false;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha Verma', email: 'asha@example.com', role: 'user' },
        }),
      ),
      http.post('/api/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderShell();

    const menuButton = await screen.findByRole('button', { name: /asha verma/i });
    expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    await user.click(menuButton);
    await user.click(screen.getByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    });
    expect(loggedOut).toBe(true);
  });

  it('AppShell: shows Admin link only for admin users', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'a1', name: 'Site Admin', email: 'admin@example.com', role: 'admin' },
        }),
      ),
    );

    renderShell();

    const adminLink = await screen.findByRole('link', { name: /^admin$/i });
    expect(adminLink).toHaveAttribute('href', '/admin');
  });
});
