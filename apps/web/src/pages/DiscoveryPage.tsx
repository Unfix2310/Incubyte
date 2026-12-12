import { EVENT_CATEGORIES, type EventCategory } from '@ticketcraft/shared';
import { focusManager, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { EventCard } from '../components/EventCard.js';
import { EventHero } from '../components/EventHero.js';
import { FilterBar, type DiscoveryFilterState } from '../components/FilterBar.js';
import { Pagination } from '../components/ui/Pagination.js';
import { CardGridSkeleton, EmptyState, ErrorState } from '../components/ui/StateBlocks.js';
import {
  ApiError,
  apiFetch,
  type EventFacetsResponse,
  type EventListResponse,
} from '../lib/api.js';
import { clearPreferredCity, getPreferredCity, setPreferredCity } from '../lib/preferences.js';

const CATEGORY_SET = new Set<string>(EVENT_CATEGORIES);

function parseFilters(params: URLSearchParams): {
  filters: DiscoveryFilterState;
  page: number;
} {
  const rawCategories = (params.get('category') ?? '')
    .split(',')
    .map((c) => c.trim())
    .filter((c): c is EventCategory => CATEGORY_SET.has(c));

  const rawSort = params.get('sort');
  const sort: DiscoveryFilterState['sort'] =
    rawSort === 'priceAsc' || rawSort === 'priceDesc' ? rawSort : 'date';

  const rawPage = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  return {
    filters: {
      q: params.get('q') ?? '',
      categories: rawCategories,
      city: params.get('city') ?? '',
      dateFrom: params.get('dateFrom') ?? '',
      dateTo: params.get('dateTo') ?? '',
      minPricePaise: params.get('minPricePaise') ?? '',
      maxPricePaise: params.get('maxPricePaise') ?? '',
      sort,
    },
    page,
  };
}

function buildSearchParams(filters: DiscoveryFilterState, page: number): URLSearchParams {
  const next = new URLSearchParams();
  if (filters.q) next.set('q', filters.q);
  if (filters.categories.length > 0) next.set('category', filters.categories.join(','));
  if (filters.city) next.set('city', filters.city);
  if (filters.dateFrom) next.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) next.set('dateTo', filters.dateTo);
  if (filters.minPricePaise) next.set('minPricePaise', filters.minPricePaise);
  if (filters.maxPricePaise) next.set('maxPricePaise', filters.maxPricePaise);
  if (filters.sort !== 'date') next.set('sort', filters.sort);
  if (page > 1) next.set('page', String(page));
  return next;
}

export default function DiscoveryPage(): ReactNode {
  const [searchParams, setSearchParams] = useSearchParams();
  const appliedCityPrefRef = useRef(false);

  useEffect(() => {
    const onFocus = () => {
      focusManager.setFocused(true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  useEffect(() => {
    if (appliedCityPrefRef.current) return;
    appliedCityPrefRef.current = true;
    if (searchParams.toString() === '') {
      const preferred = getPreferredCity();
      if (preferred) {
        setSearchParams({ city: preferred }, { replace: true });
      }
    }
  }, [searchParams, setSearchParams]);

  const { filters, page } = useMemo(() => parseFilters(searchParams), [searchParams]);

  const hasActiveFilters = Boolean(
    filters.q ||
    filters.categories.length > 0 ||
    filters.city ||
    filters.dateFrom ||
    filters.dateTo ||
    filters.minPricePaise ||
    filters.maxPricePaise,
  );

  const apiQueryString = useMemo(() => {
    const params = buildSearchParams(filters, page);
    params.set('pageSize', '12');
    return params.toString();
  }, [filters, page]);

  const facetsQuery = useQuery({
    queryKey: ['events', 'facets'],
    queryFn: () => apiFetch<EventFacetsResponse>('/api/events/facets'),
    refetchOnWindowFocus: true,
  });

  const featuredQuery = useQuery({
    queryKey: ['events', 'featured'],
    queryFn: () => apiFetch<EventListResponse>('/api/events?featured=true&pageSize=1'),
    enabled: !hasActiveFilters,
    refetchOnWindowFocus: true,
  });

  const eventsQuery = useQuery({
    queryKey: ['events', 'list', apiQueryString],
    queryFn: () => apiFetch<EventListResponse>(`/api/events?${apiQueryString}`),
    refetchOnWindowFocus: true,
  });

  const handleFilterChange = useCallback(
    (patch: Partial<DiscoveryFilterState>) => {
      if ('city' in patch) {
        if (patch.city) {
          setPreferredCity(patch.city);
        } else {
          clearPreferredCity();
        }
      }
      const merged: DiscoveryFilterState = { ...filters, ...patch };
      setSearchParams(buildSearchParams(merged, 1));
    },
    [filters, setSearchParams],
  );

  const handleClear = useCallback(() => {
    clearPreferredCity();
    setSearchParams(new URLSearchParams());
  }, [setSearchParams]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      setSearchParams(buildSearchParams(filters, nextPage));
    },
    [filters, setSearchParams],
  );

  const featuredEvent = featuredQuery.data?.items[0] ?? null;
  const eventsData = eventsQuery.data;
  const totalLabel =
    eventsData !== undefined
      ? `Showing ${eventsData.total} upcoming ${eventsData.total === 1 ? 'event' : 'events'}`
      : 'Upcoming events';

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-2 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Discover events
          </h1>
          <p className="mt-1.5 text-sm text-muted sm:text-base">
            Curated live music, comedy, sports, theatre, conferences, and workshops.
          </p>
        </div>
        <p className="text-sm font-medium text-muted tabular-nums">{totalLabel}</p>
      </div>

      <EventHero
        event={featuredEvent}
        hidden={hasActiveFilters}
        loading={featuredQuery.isLoading}
      />

      <FilterBar
        filters={filters}
        facets={facetsQuery.data}
        hasActiveFilters={hasActiveFilters}
        onChange={handleFilterChange}
        onClear={handleClear}
      />

      {eventsQuery.isLoading ? (
        <CardGridSkeleton />
      ) : eventsQuery.isError ? (
        <ErrorState
          title="Could not load events"
          message={
            eventsQuery.error instanceof ApiError
              ? eventsQuery.error.message
              : 'Unable to reach the server right now.'
          }
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : !eventsData || eventsData.items.length === 0 ? (
        <EmptyState
          title="No events match your filters"
          description="Try clearing a filter or broadening your search query."
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {eventsData.items.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
          <Pagination
            page={eventsData.page}
            pageSize={eventsData.pageSize}
            total={eventsData.total}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </div>
  );
}
