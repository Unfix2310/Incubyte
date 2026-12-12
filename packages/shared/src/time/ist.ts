import { AppError, ERROR_CODES } from '../errors.js';

export interface IstDayBounds {
  start: Date;
  endExclusive: Date;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function assertValidCalendarDate(date: string): string {
  const match = DATE_RE.exec(date);
  if (!match) {
    throw new AppError('VALIDATION_ERROR', ERROR_CODES.VALIDATION_ERROR, 'Invalid date format.', [
      { path: 'date', message: 'Expected YYYY-MM-DD' },
    ]);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new AppError('VALIDATION_ERROR', ERROR_CODES.VALIDATION_ERROR, 'Invalid calendar date.', [
      { path: 'date', message: 'Date does not exist' },
    ]);
  }
  return date;
}

export function istLocalToIso(date: string, time: string): string {
  const validDate = assertValidCalendarDate(date);
  const timeMatch = TIME_RE.exec(time);
  const hour = timeMatch ? Number(timeMatch[1]) : -1;
  const minute = timeMatch ? Number(timeMatch[2]) : -1;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new AppError('VALIDATION_ERROR', ERROR_CODES.VALIDATION_ERROR, 'Invalid time format.', [
      { path: 'time', message: 'Expected HH:mm' },
    ]);
  }
  // D9: Asia/Kolkata is fixed +05:30 with no DST
  return `${validDate}T${time}:00+05:30`;
}

export function istDayBounds(date: string): IstDayBounds {
  const validDate = assertValidCalendarDate(date);
  const start = new Date(`${validDate}T00:00:00+05:30`);
  const endExclusive = new Date(start.getTime() + DAY_MS);
  return { start, endExclusive };
}

export function formatIst(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) {
    throw new AppError('VALIDATION_ERROR', ERROR_CODES.VALIDATION_ERROR, 'Invalid timestamp.');
  }
  return istFormatter.format(date);
}
