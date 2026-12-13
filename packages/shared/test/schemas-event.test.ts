import { describe, expect, it } from 'vitest';
import {
  createEventBodySchema,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
} from '../src/schemas/event.js';

describe('BR-02: eventBodySchema', () => {
  const now = new Date('2026-10-18T12:00:00.000Z');
  const validPayload = {
    code: ' tc-ahm-1018 ',
    name: 'Prateek Kuhad: Silhouettes Tour',
    venue: 'GMDC Ground',
    city: 'Ahmedabad',
    category: 'concert' as const,
    startsAt: '2026-10-18T14:30:00.000Z',
    pricePaise: 149_900,
    capacity: 500,
  };

  it('schemas: categories and labels match SPEC', () => {
    expect(EVENT_CATEGORIES).toEqual([
      'concert',
      'comedy',
      'sports',
      'conference',
      'theatre',
      'workshop',
    ]);
    expect(EVENT_CATEGORY_LABELS.conference).toBe('Tech & Conferences');
  });

  it('BR-02: eventBodySchema normalizes code, defaults optional fields, and accepts capacity 0', () => {
    const schema = createEventBodySchema(now);
    const parsed = schema.parse({
      ...validPayload,
      capacity: 0,
      imageUrl: 'https://cdn.example.com/a.webp',
    });
    expect(parsed).toEqual({
      ...validPayload,
      code: 'TC-AHM-1018',
      description: '',
      capacity: 0,
      imageUrl: 'https://cdn.example.com/a.webp',
      isFeatured: false,
    });
  });

  it('BR-02: eventBodySchema accepts safe local /images/events/*.webp and /images/fallback/*.webp paths', () => {
    const schema = createEventBodySchema(now);
    const parsedEventImg = schema.parse({
      ...validPayload,
      imageUrl: ' /images/events/monsoon-acoustic-gala.webp ',
    });
    expect(parsedEventImg.imageUrl).toBe('/images/events/monsoon-acoustic-gala.webp');

    const parsedFallbackImg = schema.parse({
      ...validPayload,
      imageUrl: '/images/fallback/concert.webp',
    });
    expect(parsedFallbackImg.imageUrl).toBe('/images/fallback/concert.webp');
  });

  it.each([
    ['past startsAt', { startsAt: '2026-10-18T11:59:59.000Z' }],
    ['startsAt equal to now', { startsAt: '2026-10-18T12:00:00.000Z' }],
    ['invalid startsAt', { startsAt: 'not-a-date' }],
    ['pricePaise 0', { pricePaise: 0 }],
    ['pricePaise > max', { pricePaise: 10_000_001 }],
    ['capacity -1', { capacity: -1 }],
    ['capacity > max', { capacity: 100_001 }],
    ['bad category', { category: 'opera' }],
    ['empty city', { city: '   ' }],
    ['http imageUrl', { imageUrl: 'http://example.com/img.png' }],
    ['javascript imageUrl', { imageUrl: 'javascript:alert(1)' }],
    ['protocol-relative imageUrl', { imageUrl: '//evil.example.com/img.webp' }],
    ['traversal imageUrl', { imageUrl: '/images/events/../secret.webp' }],
    ['non-webp local imageUrl', { imageUrl: '/images/events/poster.svg' }],
    ['bad event code', { code: 'bad code' }],
  ])('BR-02: rejects %s', (_label, override) => {
    const schema = createEventBodySchema(now);
    expect(schema.safeParse({ ...validPayload, ...override }).success).toBe(false);
  });
});
