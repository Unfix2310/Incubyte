import { z } from 'zod';

export const ticketBodySchema = z.never();
export const addSeatsSchema = z.never();
export const myBookingsQuerySchema = z.never();

export type TicketBodyInput = { tickets: number };
export type AddSeatsInput = { seats: number };
export type MyBookingsQueryInput = {
  view: 'upcoming' | 'past' | 'cancelled';
  page: number;
  pageSize: number;
};
