import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, apiFetch } from '../src/lib/api.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('lib/api', () => {
  it('api client: adds X-Requested-With, sends same-origin cookies, and returns parsed JSON', async () => {
    let seenHeader: string | null = null;
    let seenContentType: string | null = null;

    server.use(
      http.post('http://localhost/api/auth/login', ({ request }) => {
        seenHeader = request.headers.get('x-requested-with');
        seenContentType = request.headers.get('content-type');
        return HttpResponse.json({ user: { id: 'u1', name: 'Asha', role: 'user' } });
      }),
    );

    const originalFetch = globalThis.fetch;
    let seenCredentials: RequestCredentials | undefined;
    globalThis.fetch = (input, init) => {
      seenCredentials = init?.credentials;
      return originalFetch(input, init);
    };

    try {
      const data = await apiFetch<{ user: { id: string } }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'a@b.com', password: 'Password123!' }),
      });

      expect(data.user.id).toBe('u1');
      expect(seenHeader).toBe('fetch');
      expect(seenContentType).toBe('application/json');
      expect(seenCredentials).toBe('same-origin');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('api client: maps backend error envelope to ApiError with code, status, and details', async () => {
    server.use(
      http.post('http://localhost/api/events/ev1/book', () =>
        HttpResponse.json(
          {
            error: {
              code: 'INSUFFICIENT_SEATS',
              message: 'Only 2 seats remaining.',
              details: { available: 2 },
            },
          },
          { status: 409 },
        ),
      ),
    );

    await expect(
      apiFetch('/api/events/ev1/book', { method: 'POST', body: JSON.stringify({ tickets: 5 }) }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe('INSUFFICIENT_SEATS');
      expect(apiErr.status).toBe(409);
      expect(apiErr.message).toBe('Only 2 seats remaining.');
      expect(apiErr.details).toEqual({ available: 2 });
      return true;
    });
  });

  it('api client: returns undefined on 204 No Content and throws ApiError on non-JSON failure', async () => {
    server.use(
      http.delete('http://localhost/api/events/ev1', () => new HttpResponse(null, { status: 204 })),
      http.get('http://localhost/api/broken', () =>
        HttpResponse.text('Bad Gateway', { status: 502 }),
      ),
    );

    const empty = await apiFetch<void>('/api/events/ev1', { method: 'DELETE' });
    expect(empty).toBeUndefined();

    await expect(apiFetch('/api/broken')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'HTTP_ERROR',
      status: 502,
    });
  });
});
