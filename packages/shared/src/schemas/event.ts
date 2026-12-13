import { z } from 'zod';
import { MAX_PRICE_PAISE, MIN_PRICE_PAISE } from '../money/paise.js';
import { EVENT_CODE_REGEX } from '../rules/eventCode.js';

export const EVENT_CATEGORIES = [
  'concert',
  'comedy',
  'sports',
  'conference',
  'theatre',
  'workshop',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  concert: 'Concerts',
  comedy: 'Comedy',
  sports: 'Sports',
  conference: 'Tech & Conferences',
  theatre: 'Theatre',
  workshop: 'Workshops',
};

const LOCAL_EVENT_IMAGE_REGEX = /^\/images\/(?:events|fallback)\/[a-z0-9-]+\.webp$/;

function isValidEventImageUrl(val: string): boolean {
  if (LOCAL_EVENT_IMAGE_REGEX.test(val)) {
    return true;
  }
  if (!/^https:\/\//i.test(val)) {
    return false;
  }
  return z.string().url().safeParse(val).success;
}

const eventImageUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    isValidEventImageUrl,
    'imageUrl must be an https:// URL or local /images/events/*.webp path',
  )
  .nullable()
  .optional()
  .transform((val) => val ?? null);

export function createEventBodySchema(now: Date) {
  return z.object({
    code: z
      .string()
      .trim()
      .transform((s) => s.toUpperCase())
      .refine((s) => EVENT_CODE_REGEX.test(s), 'Invalid event code format'),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(4000).optional().default(''),
    venue: z.string().trim().min(1).max(120),
    city: z.string().trim().min(1).max(80),
    category: z.enum(EVENT_CATEGORIES),
    startsAt: z
      .string()
      .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid timestamp')
      .refine((s) => Date.parse(s) > now.getTime(), 'startsAt must be in the future'),
    pricePaise: z.number().int().min(MIN_PRICE_PAISE).max(MAX_PRICE_PAISE),
    capacity: z.number().int().min(0).max(100_000),
    imageUrl: eventImageUrlSchema,
    isFeatured: z.boolean().optional().default(false),
  });
}

export type EventBodyInput = z.infer<ReturnType<typeof createEventBodySchema>>;
