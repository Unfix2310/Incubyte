import type { Clock } from '../../src/clock.js';
import { parseConfig, type AppConfig } from '../../src/config/env.js';

export const CSRF_HEADERS = { 'X-Requested-With': 'ticketcraft' } as const;

export function makeTestConfig(overrides: Record<string, string> = {}): AppConfig {
  return parseConfig({
    NODE_ENV: 'test',
    PORT: '3000',
    DATABASE_URL: 'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test',
    JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    SESSION_TTL_HOURS: '24',
    APP_ORIGIN: 'http://localhost:5173',
    ...overrides,
  });
}

export function makeFixedClock(iso = '2026-10-18T12:00:00.000Z'): Clock & {
  setNow: (next: Date | string) => void;
} {
  let current = new Date(iso);
  return {
    now: () => current,
    setNow: (next: Date | string) => {
      current = typeof next === 'string' ? new Date(next) : next;
    },
  };
}
