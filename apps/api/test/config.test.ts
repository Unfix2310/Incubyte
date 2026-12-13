import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  loadConfig,
  loadOptionalEnvFiles,
  parseConfig,
  resolveDbEnvCandidates,
} from '../src/config/env.js';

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

  it('env: resolves root .env from db module dir and loads missing vars without overwriting existing ones', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-env-'));
    const envFile = path.join(tmpDir, '.env');
    fs.writeFileSync(
      envFile,
      'TC_TEST_FROM_FILE=loaded-from-dotenv\nTC_TEST_EXISTING=from-dotenv-should-not-win\n',
      'utf8',
    );

    const prevFromFile = process.env['TC_TEST_FROM_FILE'];
    const prevExisting = process.env['TC_TEST_EXISTING'];
    delete process.env['TC_TEST_FROM_FILE'];
    process.env['TC_TEST_EXISTING'] = 'already-in-env';

    try {
      const candidates = resolveDbEnvCandidates('/repo/apps/api/src/db', '/repo/apps/api');
      expect(candidates).toEqual(['/repo/apps/api/.env', '/repo/.env']);

      loadOptionalEnvFiles([path.join(tmpDir, 'missing.env'), envFile]);
      expect(process.env['TC_TEST_FROM_FILE']).toBe('loaded-from-dotenv');
      expect(process.env['TC_TEST_EXISTING']).toBe('already-in-env');
    } finally {
      if (prevFromFile === undefined) {
        delete process.env['TC_TEST_FROM_FILE'];
      } else {
        process.env['TC_TEST_FROM_FILE'] = prevFromFile;
      }
      if (prevExisting === undefined) {
        delete process.env['TC_TEST_EXISTING'];
      } else {
        process.env['TC_TEST_EXISTING'] = prevExisting;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
