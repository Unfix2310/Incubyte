import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AvailabilityBadge } from '../src/components/AvailabilityBadge.js';

describe('AvailabilityBadge', () => {
  it('AvailabilityBadge: renders distinct accessible text for every availability state', () => {
    const { rerender } = render(<AvailabilityBadge availability="available" seatsAvailable={42} />);
    expect(screen.getByText(/42 seats left|available/i)).toBeInTheDocument();

    rerender(<AvailabilityBadge availability="few_left" seatsAvailable={5} />);
    expect(screen.getByText(/only 5 left/i)).toBeInTheDocument();

    rerender(<AvailabilityBadge availability="coming_soon" seatsAvailable={0} />);
    expect(screen.getByText(/coming soon/i)).toBeInTheDocument();

    rerender(<AvailabilityBadge availability="sold_out" seatsAvailable={0} />);
    expect(screen.getByText(/sold out/i)).toBeInTheDocument();

    rerender(<AvailabilityBadge availability="started" seatsAvailable={10} />);
    expect(screen.getByText(/closed/i)).toBeInTheDocument();
  });
});
