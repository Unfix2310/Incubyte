import type { EventAvailability, EventCategory } from '@ticketcraft/shared';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  createdAt?: string;
}

export interface EventDto {
  id: string;
  code: string;
  name: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  pricePaise: number;
  capacity: number;
  seatsAvailable: number;
  imageUrl: string | null;
  isFeatured: boolean;
  availability: EventAvailability;
  bookable: boolean;
}

export interface AdminEventDto extends EventDto {
  ticketsSold: number;
  ticketsHeld: number;
}

export interface EventListResponse<TEvent extends EventDto = EventDto> {
  items: TEvent[];
  page: number;
  pageSize: number;
  total: number;
}

export interface EventFacetsResponse {
  cities: string[];
  categories: Array<{ value: EventCategory; count: number }>;
  priceRangePaise: {
    min: number | null;
    max: number | null;
  };
}

export interface BookingDto {
  id: string;
  reference: string;
  eventId: string;
  tickets: number;
  unitPricePaise: number;
  totalPaise: number;
  status: 'confirmed' | 'cancelled';
  displayStatus: 'upcoming' | 'past' | 'cancelled';
  canCancel: boolean;
  bookedAt: string;
  cancelledAt: string | null;
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    city: string;
    category: EventCategory;
    startsAt: string;
    imageUrl: string | null;
  };
}

export interface BookingsMeResponse {
  items: BookingDto[];
  counts: {
    upcoming: number;
    past: number;
    cancelled: number;
  };
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminStatsDto {
  totalEvents: number;
  upcomingEvents: number;
  confirmedBookings: number;
  ticketsAvailable: number;
  ticketsHeld: number;
}

export interface ReservationDto {
  id: string;
  eventId: string;
  tickets: number;
  unitPricePaise: number;
  totalPaise: number;
  createdAt: string;
  expiresAt: string;
  serverNow: string;
  status: 'active' | 'expired' | 'released' | 'consumed';
  bookingId: string | null;
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    city: string;
    category: EventCategory;
    startsAt: string;
    imageUrl: string | null;
  };
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Requested-With', 'ticketcraft');
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (typeof init?.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers,
    });
  } catch (err) {
    throw new ApiError(
      'NETWORK_ERROR',
      0,
      err instanceof Error ? err.message : 'Network request failed.',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText.length > 0) {
    try {
      parsed = JSON.parse(rawText) as unknown;
    } catch {
      if (!response.ok) {
        throw new ApiError(
          'HTTP_ERROR',
          response.status,
          rawText || response.statusText || 'Request failed.',
        );
      }
      throw new ApiError('INVALID_RESPONSE', response.status, 'Invalid JSON response from server.');
    }
  }

  if (!response.ok) {
    const envelope = (parsed && typeof parsed === 'object' ? parsed : {}) as ErrorEnvelope;
    const code = envelope.error?.code ?? 'HTTP_ERROR';
    const message = envelope.error?.message ?? (response.statusText || 'Request failed.');
    throw new ApiError(code, response.status, message, envelope.error?.details);
  }

  return parsed as T;
}
