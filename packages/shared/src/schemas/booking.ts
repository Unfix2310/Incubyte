import { z } from 'zod';

export const ticketBodySchema = z.object({
  tickets: z.number().int().min(1),
});

export const addSeatsSchema = z.object({
  seats: z.number().int().min(1).max(100_000),
});

export const myBookingsQuerySchema = z.object({
  view: z.enum(['upcoming', 'past', 'cancelled']).default('upcoming'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export type TicketBodyInput = z.infer<typeof ticketBodySchema>;
export type AddSeatsInput = z.infer<typeof addSeatsSchema>;
export type MyBookingsQueryInput = z.infer<typeof myBookingsQuerySchema>;
