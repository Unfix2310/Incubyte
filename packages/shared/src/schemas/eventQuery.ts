import { z } from 'zod';
import { istDayBounds } from '../time/ist.js';
import { EVENT_CATEGORIES, type EventCategory } from './event.js';

function optionalTrimmedString(max: number) {
  return z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length <= max, `Must be at most ${max} characters`)
    .transform((s) => (s.length === 0 ? undefined : s))
    .optional();
}

const optionalDateSchema = z
  .string()
  .trim()
  .refine((val) => {
    try {
      istDayBounds(val);
      return true;
    } catch {
      return false;
    }
  }, 'Invalid YYYY-MM-DD date')
  .optional();

const optionalNonNegInt = z.preprocess(
  (val) => (val === '' || val === undefined ? undefined : val),
  z.coerce.number().int().min(0).optional(),
);

const categorySet = new Set<string>(EVENT_CATEGORIES);

const optionalCategoryList = z
  .string()
  .transform((raw) =>
    raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .refine((items) => items.every((item) => categorySet.has(item)), 'Unknown event category')
  .transform((items): EventCategory[] | undefined => {
    if (items.length === 0) return undefined;
    return Array.from(new Set(items)) as EventCategory[];
  })
  .optional();

const optionalFeatured = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional();

export const listEventsQuerySchema = z
  .object({
    q: optionalTrimmedString(100),
    venue: optionalTrimmedString(120),
    city: optionalTrimmedString(80),
    category: optionalCategoryList,
    dateFrom: optionalDateSchema,
    dateTo: optionalDateSchema,
    minPricePaise: optionalNonNegInt,
    maxPricePaise: optionalNonNegInt,
    featured: optionalFeatured,
    sort: z.enum(['date', 'priceAsc', 'priceDesc']).default('date'),
    scope: z.enum(['upcoming', 'all']).default('upcoming'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(12),
  })
  .refine(
    (data) =>
      data.minPricePaise === undefined ||
      data.maxPricePaise === undefined ||
      data.minPricePaise <= data.maxPricePaise,
    { message: 'minPricePaise must not exceed maxPricePaise', path: ['minPricePaise'] },
  )
  .transform(({ category, ...rest }) => {
    const out: ListEventsQuery = {
      sort: rest.sort,
      scope: rest.scope,
      page: rest.page,
      pageSize: rest.pageSize,
    };
    if (rest.q !== undefined) out.q = rest.q;
    if (rest.venue !== undefined) out.venue = rest.venue;
    if (rest.city !== undefined) out.city = rest.city;
    if (category !== undefined) out.categories = category;
    if (rest.dateFrom !== undefined) out.dateFrom = rest.dateFrom;
    if (rest.dateTo !== undefined) out.dateTo = rest.dateTo;
    if (rest.minPricePaise !== undefined) out.minPricePaise = rest.minPricePaise;
    if (rest.maxPricePaise !== undefined) out.maxPricePaise = rest.maxPricePaise;
    if (rest.featured !== undefined) out.featured = rest.featured;
    return out;
  });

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
