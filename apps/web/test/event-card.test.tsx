import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { EventCard } from '../src/components/EventCard.js';
import type { EventDto } from '../src/lib/api.js';

function makeEvent(overrides: Partial<EventDto> = {}): EventDto {
  return {
    id: 'ev-1',
    code: 'TC-1',
    name: 'Sunset Acoustic',
    description: 'Live set under the stars.',
    venue: 'NCPA Tata Theatre',
    city: 'Mumbai',
    category: 'concert',
    startsAt: '2026-10-20T14:00:00.000Z',
    pricePaise: 150_000,
    capacity: 100,
    seatsAvailable: 45,
    imageUrl: null,
    isFeatured: false,
    availability: 'available',
    bookable: true,
    ...overrides,
  };
}

describe('EventCard', () => {
  it('EventCard: displays event metadata from props and active Book link when bookable', () => {
    render(
      <MemoryRouter>
        <EventCard event={makeEvent()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Sunset Acoustic' })).toBeInTheDocument();
    expect(screen.getByText(/NCPA Tata Theatre/)).toBeInTheDocument();
    expect(screen.getByText(/Mumbai/)).toBeInTheDocument();
    expect(screen.getByText(/₹1,500/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^book$/i })).toHaveAttribute('href', '/events/ev-1');
  });

  it.each([
    ['coming_soon', 'Coming soon'],
    ['sold_out', 'Sold out'],
    ['started', 'Closed'],
  ] as const)(
    'EventCard: renders disabled CTA labeled "%s" when availability is %s',
    (availability, label) => {
      render(
        <MemoryRouter>
          <EventCard event={makeEvent({ availability, bookable: false, seatsAvailable: 0 })} />
        </MemoryRouter>,
      );

      const cta = screen.getByRole('button', { name: label });
      expect(cta).toBeDisabled();
    },
  );
});
