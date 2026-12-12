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

export interface EventBodyInput {
  code: string;
  name: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  pricePaise: number;
  capacity: number;
  imageUrl: string | null;
  isFeatured: boolean;
}

export function createEventBodySchema(_now: Date) {
  throw new Error('not implemented');
}
