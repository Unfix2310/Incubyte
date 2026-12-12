import { describe, expect, it } from 'vitest';
import { computeReservationExpiry, deriveReservationStatus } from '../src/index.js';

describe('rules/reservations', () => {
  it('D4/BR-14: deriveReservationStatus covers consumed, released, boundary expiry, and active', () => {
    const now = new Date('2026-10-18T12:00:00.000Z');
    const future = new Date('2026-10-18T12:08:00.000Z');
    const past = new Date('2026-10-18T11:59:59.000Z');

    expect(
      deriveReservationStatus({ expiresAt: past, releasedAt: null, consumedAt: now }, now),
    ).toBe('consumed');

    expect(
      deriveReservationStatus({ expiresAt: future, releasedAt: now, consumedAt: null }, now),
    ).toBe('released');

    // Boundary equality expiresAt === now is strictly expired (no grace)
    expect(
      deriveReservationStatus({ expiresAt: now, releasedAt: null, consumedAt: null }, now),
    ).toBe('expired');

    expect(
      deriveReservationStatus({ expiresAt: past, releasedAt: null, consumedAt: null }, now),
    ).toBe('expired');

    expect(
      deriveReservationStatus(
        { expiresAt: future.toISOString(), releasedAt: null, consumedAt: null },
        now,
      ),
    ).toBe('active');
  });

  it('S13: computeReservationExpiry sets now + TTL capped at event startsAt', () => {
    const now = new Date('2026-10-18T12:00:00.000Z');
    const farStart = new Date('2026-10-18T15:00:00.000Z');
    const nearStart = new Date('2026-10-18T12:03:00.000Z');

    expect(computeReservationExpiry(now, farStart, 480).toISOString()).toBe(
      '2026-10-18T12:08:00.000Z',
    );
    expect(computeReservationExpiry(now, nearStart, 480).toISOString()).toBe(
      '2026-10-18T12:03:00.000Z',
    );
  });
});
