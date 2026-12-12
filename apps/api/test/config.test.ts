import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config/env.js';

describe('config/env', () => {
  it('BR-env: rejects JWT_SECRET shorter than 32 chars', () => {
    expect(() =>
      parseConfig({
        NODE_ENV: 'test',
        PORT: '3000',
        DATABASE_URL: 'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test',
        JWT_SECRET: 'too-short-secret',
        APP_ORIGIN: 'http://localhost:5173',
      }),
    ).toThrow(/JWT_SECRET|32/);
  });
});
