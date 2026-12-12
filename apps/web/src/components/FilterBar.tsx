import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  rupeesToPaise,
  type EventCategory,
} from '@ticketcraft/shared';
import { RotateCcw, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { EventFacetsResponse } from '../lib/api.js';

export interface DiscoveryFilterState {
  q: string;
  categories: EventCategory[];
  city: string;
  dateFrom: string;
  dateTo: string;
  minPricePaise: string;
  maxPricePaise: string;
  sort: 'date' | 'priceAsc' | 'priceDesc';
}

export interface FilterBarProps {
  filters: DiscoveryFilterState;
  facets?: EventFacetsResponse | undefined;
  hasActiveFilters: boolean;
  onChange: (patch: Partial<DiscoveryFilterState>) => void;
  onClear: () => void;
}

function paiseToRupeeField(paiseRaw: string): string {
  if (!paiseRaw) return '';
  const num = Number(paiseRaw);
  if (!Number.isFinite(num) || num <= 0) return '';
  const whole = Math.trunc(num / 100);
  const frac = num % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

function rupeeInputToPaiseString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    return String(rupeesToPaise(trimmed));
  } catch {
    return '';
  }
}

export function FilterBar({
  filters,
  facets,
  hasActiveFilters,
  onChange,
  onClear,
}: FilterBarProps): ReactNode {
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [minDraft, setMinDraft] = useState(() => paiseToRupeeField(filters.minPricePaise));
  const [maxDraft, setMaxDraft] = useState(() => paiseToRupeeField(filters.maxPricePaise));

  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    setMinDraft(paiseToRupeeField(filters.minPricePaise));
  }, [filters.minPricePaise]);

  useEffect(() => {
    setMaxDraft(paiseToRupeeField(filters.maxPricePaise));
  }, [filters.maxPricePaise]);

  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === filters.q) return;
    const handle = setTimeout(() => {
      onChange({ q: trimmed });
    }, 300);
    return () => clearTimeout(handle);
  }, [searchDraft, filters.q, onChange]);

  const categoryCounts = new Map(facets?.categories.map((c) => [c.value, c.count]) ?? []);

  const toggleCategory = (category: EventCategory) => {
    const exists = filters.categories.includes(category);
    const next = exists
      ? filters.categories.filter((item) => item !== category)
      : [...filters.categories, category];
    onChange({ categories: next });
  };

  return (
    <section aria-label="Search and filter events" className="space-y-4">
      <div className="relative">
        <label htmlFor="event-search" className="sr-only">
          Search events
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          id="event-search"
          type="search"
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          placeholder="Search concerts, comedy, tech conferences, venues..."
          className="min-h-12 w-full rounded-xl border border-border-strong bg-surface py-3 pr-4 pl-11 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
        />
      </div>

      <div role="group" aria-label="Event categories" className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={filters.categories.length === 0}
          onClick={() => onChange({ categories: [] })}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring ${
            filters.categories.length === 0
              ? 'border-accent bg-accent text-on-accent'
              : 'border-border-strong bg-surface text-ink hover:bg-surface-low'
          }`}
        >
          All Events
        </button>
        {EVENT_CATEGORIES.map((category) => {
          const active = filters.categories.includes(category);
          const count = categoryCounts.get(category);
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              onClick={() => toggleCategory(category)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring ${
                active
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border-strong bg-surface text-ink hover:bg-surface-low'
              }`}
            >
              <span>{EVENT_CATEGORY_LABELS[category]}</span>
              {count !== undefined && (
                <span className={active ? 'tabular-nums' : 'text-muted tabular-nums'}>
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label htmlFor="filter-city" className="block text-xs font-medium text-muted">
            City
          </label>
          <select
            id="filter-city"
            value={filters.city}
            onChange={(e) => onChange({ city: e.target.value })}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <option value="">All cities</option>
            {(facets?.cities ?? []).map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-date-from" className="block text-xs font-medium text-muted">
            From date
          </label>
          <input
            id="filter-date-from"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ dateFrom: e.target.value })}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
          />
        </div>

        <div>
          <label htmlFor="filter-date-to" className="block text-xs font-medium text-muted">
            To date
          </label>
          <input
            id="filter-date-to"
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ dateTo: e.target.value })}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
          />
        </div>

        <div>
          <label htmlFor="filter-min-price" className="block text-xs font-medium text-muted">
            Min price (₹)
          </label>
          <input
            id="filter-min-price"
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="0"
            value={minDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setMinDraft(raw);
              onChange({ minPricePaise: rupeeInputToPaiseString(raw) });
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
          />
        </div>

        <div>
          <label htmlFor="filter-max-price" className="block text-xs font-medium text-muted">
            Max price (₹)
          </label>
          <input
            id="filter-max-price"
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="Any"
            value={maxDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setMaxDraft(raw);
              onChange({ maxPricePaise: rupeeInputToPaiseString(raw) });
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
          />
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-muted">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={filters.sort}
              onChange={(e) => onChange({ sort: e.target.value as DiscoveryFilterState['sort'] })}
              className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              <option value="date">Soonest first</option>
              <option value="priceAsc">Price: Low to High</option>
              <option value="priceDesc">Price: High to Low</option>
            </select>
          </div>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Clear filters
          </button>
        </div>
      )}
    </section>
  );
}
