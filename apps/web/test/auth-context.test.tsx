import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider, useAuth } from '../src/lib/auth.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function Probe() {
  const { user, isLoading, signOut } = useAuth();
  if (isLoading) return <div>loading-auth</div>;
  return (
    <div>
      <span data-testid="user-state">{user ? `${user.name}:${user.role}` : 'anonymous'}</span>
      {user && (
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      )}
    </div>
  );
}

function renderProbe() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('lib/auth AuthProvider', () => {
  it('auth: bootstrap calls /api/auth/me; 401 resolves to anonymous null user', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Not signed in.' } },
          { status: 401 },
        ),
      ),
    );

    renderProbe();

    expect(screen.getByText('loading-auth')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('user-state')).toHaveTextContent('anonymous');
    });
  });

  it('auth: bootstrap populates signed-in user and signOut calls /api/auth/logout and clears user', async () => {
    const user = userEvent.setup();
    let loggedOut = false;

    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          user: { id: 'u1', name: 'Meera Shah', email: 'meera@example.com', role: 'user' },
        }),
      ),
      http.post('/api/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderProbe();

    await waitFor(() => {
      expect(screen.getByTestId('user-state')).toHaveTextContent('Meera Shah:user');
    });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(screen.getByTestId('user-state')).toHaveTextContent('anonymous');
    });
    expect(loggedOut).toBe(true);
  });
});
