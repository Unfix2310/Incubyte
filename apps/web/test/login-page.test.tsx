import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/lib/auth.js';
import LoginPage from '../src/pages/LoginPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function DestinationProbe() {
  const loc = useLocation();
  return <div data-testid="dest-probe">{`${loc.pathname}${loc.search}`}</div>;
}

function renderLogin(initialEntry = '/login') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<div>Register Route</div>} />
            <Route path="*" element={<DestinationProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('LoginPage', () => {
  it('Login: idle, field errors on invalid submit, submitting disables button, and invalid credentials alert', async () => {
    const user = userEvent.setup();
    let resolveLogin!: () => void;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.post('/api/auth/login', async () => {
        await new Promise<void>((resolve) => {
          resolveLogin = resolve;
        });
        return HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } },
          { status: 401 },
        );
      }),
    );

    renderLogin('/login');

    const submitBtn = await screen.findByRole('button', { name: /sign in/i });
    expect(submitBtn).toBeEnabled();

    // Invalid empty/short submit triggers field errors without calling API
    await user.click(submitBtn);
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), 'asha@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPassword1!');
    await user.click(submitBtn);

    await waitFor(() => {
      expect(submitBtn).toBeDisabled();
    });

    resolveLogin();

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid email or password/i);
    expect(submitBtn).toBeEnabled();
  });

  it('Login: already signed in redirects immediately and successful login honours next param', async () => {
    const user = userEvent.setup();

    // Case 1: already signed in -> redirect to next
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'asha@example.com', role: 'user' },
        }),
      ),
    );

    renderLogin('/login?next=%2Fmy-bookings');
    await waitFor(() => {
      expect(screen.getByTestId('dest-probe')).toHaveTextContent('/my-bookings');
    });

    // Case 2: anonymous submits login -> honours next query parameter
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.post('/api/auth/login', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Asha', email: 'asha@example.com', role: 'user' },
          token: 'ignored-by-spa',
        }),
      ),
    );

    renderLogin('/login?next=%2Fevents%2Fev-1%3Ftickets%3D2');
    await user.type(await screen.findByLabelText(/email/i), 'asha@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('dest-probe')).toHaveTextContent('/events/ev-1?tickets=2');
    });
  });
});
