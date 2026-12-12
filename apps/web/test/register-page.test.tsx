import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/lib/auth.js';
import RegisterPage from '../src/pages/RegisterPage.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function DestProbe() {
  const loc = useLocation();
  return <div data-testid="dest-probe">{`${loc.pathname}${loc.search}`}</div>;
}

function renderRegister(initialEntry = '/register') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<div>Login Route</div>} />
            <Route path="*" element={<DestProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('RegisterPage', () => {
  it('Register: shows field errors for missing name, invalid email, password < 8, and mismatch', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
    );

    renderRegister();

    const submit = await screen.findByRole('button', { name: /create account/i });
    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/^password$/i), 'short');
    await user.type(screen.getByLabelText(/confirm password/i), 'different');
    await user.click(submit);

    expect(await screen.findByText(/full name is required/i)).toBeInTheDocument();
    expect(screen.getByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('Register: 409 EMAIL_TAKEN surfaces field/form error clearly', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.post('/api/auth/register', () =>
        HttpResponse.json(
          { error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists.' } },
          { status: 409 },
        ),
      ),
    );

    renderRegister();

    await user.type(await screen.findByLabelText(/full name/i), 'Rohan Patel');
    await user.type(screen.getByLabelText(/email/i), 'taken@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
  });

  it('Register: success signs user in and redirects to next destination', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
      http.post('/api/auth/register', () =>
        HttpResponse.json(
          {
            user: { id: 'u2', name: 'Kavya Nair', email: 'kavya@example.com', role: 'user' },
            token: 'ignored',
          },
          { status: 201 },
        ),
      ),
    );

    renderRegister('/register?next=%2Fevents%2Fev-9');

    await user.type(await screen.findByLabelText(/full name/i), 'Kavya Nair');
    await user.type(screen.getByLabelText(/email/i), 'kavya@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByTestId('dest-probe')).toHaveTextContent('/events/ev-9');
    });
  });
});
