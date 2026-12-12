import { afterAll, describe, expect, it } from 'vitest';
import { readTxNow, systemClock } from '../src/clock.js';
import { createTestDb } from './helpers/db.js';

describe('clock / readTxNow', () => {
  const { pool, db } = createTestDb();

  afterAll(async () => {
    await pool.end();
  });

  it('systemClock.now returns a valid Date', () => {
    const now = systemClock.now();
    expect(now).toBeInstanceOf(Date);
    expect(Number.isNaN(now.getTime())).toBe(false);
  });

  it('readTxNow reads PostgreSQL clock_timestamp() when using systemClock', async () => {
    const dbNow = await readTxNow(db, systemClock);
    expect(dbNow).toBeInstanceOf(Date);
    expect(Number.isNaN(dbNow.getTime())).toBe(false);
  });
});
