import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterBar, type DiscoveryFilterState } from '../src/components/FilterBar.js';
import type { EventFacetsResponse } from '../src/lib/api.js';

const sampleFacets: EventFacetsResponse = {
  cities: ['Bengaluru', 'Mumbai'],
  categories: [
    { value: 'concert', count: 3 },
    { value: 'comedy', count: 2 },
  ],
  priceRangePaise: { min: 50_000, max: 250_000 },
};

const emptyFilters: DiscoveryFilterState = {
  q: '',
  categories: [],
  city: '',
  dateFrom: '',
  dateTo: '',
  minPricePaise: '',
  maxPricePaise: '',
  sort: 'date',
};

function Harness({ onClearSpy = vi.fn() }: { onClearSpy?: () => void }) {
  const [filters, setFilters] = useState<DiscoveryFilterState>(emptyFilters);
  const hasActiveFilters = Boolean(
    filters.q ||
    filters.categories.length > 0 ||
    filters.city ||
    filters.dateFrom ||
    filters.dateTo ||
    filters.minPricePaise ||
    filters.maxPricePaise,
  );
  return (
    <div>
      <FilterBar
        filters={filters}
        facets={sampleFacets}
        hasActiveFilters={hasActiveFilters}
        onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
        onClear={() => {
          setFilters(emptyFilters);
          onClearSpy();
        }}
      />
      <pre data-testid="filter-state">{JSON.stringify(filters)}</pre>
    </div>
  );
}

describe('FilterBar', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('FilterBar: typing search query updates q after debounce', () => {
    vi.useFakeTimers();
    render(<Harness />);

    const search = screen.getByLabelText(/search events/i);
    fireEvent.change(search, { target: { value: 'indie' } });

    expect(JSON.parse(screen.getByTestId('filter-state').textContent ?? '{}').q).toBe('');

    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(JSON.parse(screen.getByTestId('filter-state').textContent ?? '{}').q).toBe('indie');
  });

  it('FilterBar: category chips, city, date range, price controls, and Clear update filter state', () => {
    const clearSpy = vi.fn();
    render(<Harness onClearSpy={clearSpy} />);

    fireEvent.click(screen.getByRole('button', { name: /concerts/i }));
    fireEvent.change(screen.getByLabelText(/city/i), { target: { value: 'Mumbai' } });
    fireEvent.change(screen.getByLabelText(/from date/i), { target: { value: '2026-10-20' } });
    fireEvent.change(screen.getByLabelText(/to date/i), { target: { value: '2026-10-22' } });
    fireEvent.change(screen.getByLabelText(/min price/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/max price/i), { target: { value: '2000' } });

    const state = JSON.parse(screen.getByTestId('filter-state').textContent ?? '{}');
    expect(state.categories).toEqual(['concert']);
    expect(state.city).toBe('Mumbai');
    expect(state.dateFrom).toBe('2026-10-20');
    expect(state.dateTo).toBe('2026-10-22');
    expect(state.minPricePaise).toBe('50000');
    expect(state.maxPricePaise).toBe('200000');

    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(clearSpy).toHaveBeenCalledTimes(1);
    const reset = JSON.parse(screen.getByTestId('filter-state').textContent ?? '{}');
    expect(reset).toEqual(emptyFilters);
  });
});
