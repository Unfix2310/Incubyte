import { decodeJwt } from 'jose';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config/env.js';
import {
  sessionCookieName,
  signSessionToken,
  verifySessionToken,
} from '../src/modules/auth/tokens.js';

const baseConfig = parseConfig({
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  SESSION_TTL_HOURS: '24',
  APP_ORIGIN: 'http://localhost:5173',
});

describe('auth/tokens', () => {
  it('config: production cookie name uses __Host- prefix', () => {
    expect(sessionCookieName('production')).toBe('__Host-tc_session');
    expect(sessionCookieName('development')).toBe('tc_session');
    expect(sessionCookieName('test')).toBe('tc_session');
  });

  it('tokens: signs HS256 JWT with sub, iat, exp only and verifies against clock', async () => {
    const now = new Date('2026-10-18T12:00:00.000Z');
    const token = await signSessionToken('user-123', baseConfig, now);
    const claims = decodeJwt(token);
    expect(Object.keys(claims).sort()).toEqual(['exp', 'iat', 'sub']);
    expect(claims.sub).toBe('user-123');

    const verified = await verifySessionToken(token, baseConfig, now);
    expect(verified).toEqual({ sub: 'user-123' });

    const expiredAt = new Date(now.getTime() + 25 * 3600 * 1000);
    await expect(verifySessionToken(token, baseConfig, expiredAt)).rejects.toThrow();
  });
});
