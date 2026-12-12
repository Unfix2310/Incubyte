import { describe, expect, it } from 'vitest';
import { listEventsQuerySchema } from '../src/schemas/eventQuery.js';

describe('schemas: listEventsQuerySchema', () => {
  it('schemas: list query defaults sort=date, scope=upcoming, page=1, pageSize=12', () => {
    expect(listEventsQuerySchema.parse({})).toEqual({
      sort: 'date',
      scope: 'upcoming',
      page: 1,
      pageSize: 12,
    });
  });

  it('schemas: list query parses comma categories, featured boolean, prices and date bounds', () => {
    const parsed = listEventsQuerySchema.parse({
      q: '  Prateek  ',
      city: 'Ahmedabad',
      venue: 'GMDC',
      category: 'concert, comedy,concert',
      dateFrom: '2026-10-18',
      dateTo: '2026-10-20',
      minPricePaise: '50000',
      maxPricePaise: '200000',
      featured: 'true',
      sort: 'priceAsc',
      scope: 'all',
      page: '2',
      pageSize: '50',
    });

    expect(parsed).toEqual({
      q: 'Prateek',
      city: 'Ahmedabad',
      venue: 'GMDC',
      categories: ['concert', 'comedy'],
      dateFrom: '2026-10-18',
      dateTo: '2026-10-20',
      minPricePaise: 50000,
      maxPricePaise: 200000,
      featured: true,
      sort: 'priceAsc',
      scope: 'all',
      page: 2,
      pageSize: 50,
    });

    expect(listEventsQuerySchema.parse({ featured: 'false', q: '   ' })).toEqual({
      featured: false,
      sort: 'date',
      scope: 'upcoming',
      page: 1,
      pageSize: 12,
    });
  });

  it.each([
    ['pageSize > 50', { pageSize: '51' }],
    ['page < 1', { page: '0' }],
    ['invalid category', { category: 'concert,opera' }],
    ['bad dateFrom format', { dateFrom: '18-10-2026' }],
    ['non-existent dateTo', { dateTo: '2026-02-30' }],
    ['minPricePaise > maxPricePaise', { minPricePaise: '2000', maxPricePaise: '1000' }],
    ['negative minPricePaise', { minPricePaise: '-1' }],
    ['q > 100 chars', { q: 'x'.repeat(101) }],
    ['invalid featured', { featured: 'yes' }],
  ])('schemas: list query rejects %s', (_label, query) => {
    expect(listEventsQuerySchema.safeParse(query).success).toBe(false);
  });
});
