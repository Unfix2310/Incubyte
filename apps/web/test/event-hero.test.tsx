import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { EventHero } from '../src/components/EventHero.js';
import type { EventDto } from '../src/lib/api.js';

const featuredEvent: EventDto = {
  id: 'ev-feat',
  code: 'TC-FEAT',
  name: 'Monsoon Echoes Festival',
  description: 'A landmark evening of contemporary indie ensembles.',
  venue: 'Jawaharlal Nehru Stadium',
  city: 'New Delhi',
  category: 'concert',
  startsAt: '2026-10-25T13:30:00.000Z',
  pricePaise: 249_900,
  capacity: 500,
  seatsAvailable: 120,
  imageUrl: 'https://images.example.com/hero.jpg',
  isFeatured: true,
  availability: 'available',
  bookable: true,
};

describe('EventHero', () => {
  it('EventHero: renders featured event with details and link when visible', () => {
    render(
      <MemoryRouter>
        <EventHero event={featuredEvent} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/featured/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Monsoon Echoes Festival' })).toBeInTheDocument();
    expect(screen.getByText(/₹2,499/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /book|view event/i })).toHaveAttribute(
      'href',
      '/events/ev-feat',
    );
  });

  it('EventHero: renders nothing when hidden or no featured event exists', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <EventHero event={featuredEvent} hidden />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <MemoryRouter>
        <EventHero event={null} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('EventHero: renders a loading skeleton placeholder when loading and not hidden', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <EventHero event={null} loading />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/loading featured event/i)).toHaveAttribute('aria-busy', 'true');

    rerender(
      <MemoryRouter>
        <EventHero event={null} loading hidden />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
