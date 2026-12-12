import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors.js';
import { formatIst, istDayBounds, istLocalToIso } from '../src/time/ist.js';

describe('D9: IST helpers', () => {
  it('D9: istLocalToIso builds +05:30 instants', () => {
    const iso = istLocalToIso('2026-10-18', '20:00');
    expect(iso).toBe('2026-10-18T20:00:00+05:30');
    expect(new Date(iso).toISOString()).toBe('2026-10-18T14:30:00.000Z');

    expect(() => istLocalToIso('2026-02-30', '10:00')).toThrow(AppError);
    expect(() => istLocalToIso('2026-10-18', '25:00')).toThrow(AppError);
  });

  it('D9: istDayBounds is inclusive start, exclusive next day', () => {
    const { start, endExclusive } = istDayBounds('2026-10-18');
    expect(start.toISOString()).toBe('2026-10-17T18:30:00.000Z');
    expect(endExclusive.toISOString()).toBe('2026-10-18T18:30:00.000Z');
    expect(endExclusive.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);

    // 23:59 IST on Oct 18 is < endExclusive; 00:00 IST on Oct 19 is === endExclusive
    const beforeMidnight = new Date('2026-10-18T23:59:00+05:30');
    const nextMidnight = new Date('2026-10-19T00:00:00+05:30');
    expect(beforeMidnight.getTime() >= start.getTime()).toBe(true);
    expect(beforeMidnight.getTime() < endExclusive.getTime()).toBe(true);
    expect(nextMidnight.getTime() < endExclusive.getTime()).toBe(false);

    expect(() => istDayBounds('2026-13-01')).toThrow(AppError);
  });

  it('D9: formatIst renders Asia/Kolkata', () => {
    const formatted = formatIst('2026-10-18T14:30:00.000Z');
    expect(formatted).toContain('18 Oct 2026');
    expect(formatted).toContain('8:00');
    expect(formatted.toUpperCase()).toContain('PM');
    expect(formatIst(new Date('2026-10-18T18:00:00.000Z'))).toContain('11:30');
    expect(() => formatIst('not-a-date')).toThrow(AppError);
  });
});
