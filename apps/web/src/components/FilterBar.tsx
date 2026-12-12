import type { EventCategory } from '@ticketcraft/shared';
import type { ReactNode } from 'react';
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
  facets?: EventFacetsResponse;
  hasActiveFilters: boolean;
  onChange: (patch: Partial<DiscoveryFilterState>) => void;
  onClear: () => void;
}

export function FilterBar(_props: FilterBarProps): ReactNode {
  throw new Error('not implemented');
}
