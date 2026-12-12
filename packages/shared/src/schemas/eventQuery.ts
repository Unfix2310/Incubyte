import { z } from 'zod';
import type { EventCategory } from './event.js';

export const listEventsQuerySchema = z.never();

export interface ListEventsQuery {
  q?: string | undefined;
  venue?: string | undefined;
  city?: string | undefined;
  categories?: EventCategory[] | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  minPricePaise?: number | undefined;
  maxPricePaise?: number | undefined;
  featured?: boolean | undefined;
  sort: 'date' | 'priceAsc' | 'priceDesc';
  scope: 'upcoming' | 'all';
  page: number;
  pageSize: number;
}
