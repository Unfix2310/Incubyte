import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from '../src/schemas/auth.js';
import { addSeatsSchema, myBookingsQuerySchema, ticketBodySchema } from '../src/schemas/booking.js';

describe('auth & booking zod schemas', () => {
  it('schemas: register normalizes email/name and validates password length', () => {
    const parsed = registerSchema.parse({
      name: '  Aarav Mehta  ',
      email: '  Aarav@Example.COM ',
      password: 'password123',
    });
    expect(parsed).toEqual({
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      password: 'password123',
    });

    expect(
      registerSchema.safeParse({ name: '', email: 'a@b.com', password: 'password123' }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({ name: 'Aarav', email: 'bad', password: 'password123' }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({ name: 'Aarav', email: 'a@b.com', password: 'short' }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({ name: 'Aarav', email: 'a@b.com', password: 'x'.repeat(129) })
        .success,
    ).toBe(false);
  });

  it('schemas: login normalizes email and requires password', () => {
    expect(loginSchema.parse({ email: ' User@Example.com ', password: 'secret' })).toEqual({
      email: 'user@example.com',
      password: 'secret',
    });
    expect(loginSchema.safeParse({ email: 'user@example.com', password: '' }).success).toBe(false);
  });

  it('schemas: ticketBodySchema accepts integer >= 1 and rejects invalid', () => {
    expect(ticketBodySchema.parse({ tickets: 3 })).toEqual({ tickets: 3 });
    for (const bad of [0, -1, 1.5, '2', null]) {
      expect(ticketBodySchema.safeParse({ tickets: bad }).success).toBe(false);
    }
  });

  it('schemas: addSeatsSchema enforces 1..100_000 integer', () => {
    expect(addSeatsSchema.parse({ seats: 50 })).toEqual({ seats: 50 });
    for (const bad of [0, -5, 1.5, 100_001]) {
      expect(addSeatsSchema.safeParse({ seats: bad }).success).toBe(false);
    }
  });

  it('schemas: myBookingsQuerySchema defaults view=upcoming, page=1, pageSize=12 and caps pageSize<=50', () => {
    expect(myBookingsQuerySchema.parse({})).toEqual({ view: 'upcoming', page: 1, pageSize: 12 });
    expect(myBookingsQuerySchema.parse({ view: 'cancelled', page: '2', pageSize: '50' })).toEqual({
      view: 'cancelled',
      page: 2,
      pageSize: 50,
    });
    expect(myBookingsQuerySchema.safeParse({ pageSize: '51' }).success).toBe(false);
  });
});
