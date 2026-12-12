import { describe, expect, it, vi } from 'vitest';
import { loadConfig, parseConfig } from '../src/config/env.js';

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

  it('BR-env: loadConfig parses valid environment defaults cleanly', () => {
    const cfg = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test',
      JWT_SECRET: 'valid-secret-that-is-at-least-32-characters',
      APP_ORIGIN: 'http://localhost:5173',
    });
    expect(cfg.PORT).toBe(3000);
    expect(cfg.FEW_LEFT_THRESHOLD).toBe(20);

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit(1)');
    }) as never);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      expect(() => loadConfig({})).toThrow('process.exit(1)');
      expect(exitSpy).toHaveBeenCalledWith(1);
    } finally {
      exitSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });
});
