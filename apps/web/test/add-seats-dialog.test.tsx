import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AddSeatsDialog } from '../src/components/admin/AddSeatsDialog.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import type { EventDto } from '../src/lib/api.js';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const baseEvent: EventDto = {
  id: 'ev-1',
  code: 'TC-ADM-1',
  name: 'Riverfront Jazz',
  description: '',
  venue: 'Amphitheatre',
  city: 'Ahmedabad',
  category: 'concert',
  startsAt: '2026-10-25T14:00:00.000Z',
  pricePaise: 100_000,
  capacity: 100,
  seatsAvailable: 40,
  imageUrl: null,
  isFeatured: false,
  availability: 'available',
  bookable: true,
};

function renderDialog(event: EventDto | null = baseEvent, onClose = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    onClose,
    ...render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AddSeatsDialog event={event} onClose={onClose} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('AddSeatsDialog', () => {
  it('AddSeatsDialog: displays current and resulting capacity, validates invalid input, and handles success and failure', async () => {
    const user = userEvent.setup();
    let failMode = false;

    server.use(
      http.post('/api/events/ev-1/add-seats', async ({ request }) => {
        const body = (await request.json()) as { seats: number };
        if (failMode) {
          return HttpResponse.json(
            { error: { code: 'EVENT_STARTED', message: 'Event has already started.' } },
            { status: 409 },
          );
        }
        return HttpResponse.json({
          ...baseEvent,
          capacity: baseEvent.capacity + body.seats,
          seatsAvailable: baseEvent.seatsAvailable + body.seats,
        });
      }),
    );

    const first = renderDialog();

    expect(screen.getByText('100')).toBeInTheDocument();
    const input = screen.getByLabelText(/seats to add/i);

    await user.clear(input);
    await user.type(input, '0');
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(await screen.findByText(/positive whole number/i)).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, '50');
    expect(screen.getByText('150')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/added 50 seats/i);
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();

    // Failure toast
    failMode = true;
    renderDialog();
    await user.clear(screen.getByLabelText(/seats to add/i));
    await user.type(screen.getByLabelText(/seats to add/i), '10');
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already started/i);
  });
});
