import { sql } from 'drizzle-orm';
import type { Database } from './db/client.js';

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

type SqlExecutor = Pick<Database, 'execute'>;

export async function readTxNow(tx: SqlExecutor, clock: Clock): Promise<Date> {
  if (clock !== systemClock) {
    return clock.now();
  }
  // SPEC §6: production clock reads clock_timestamp() after acquiring the row lock
  const result = await tx.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
  const raw = result.rows[0]?.now;
  return raw instanceof Date ? raw : new Date(String(raw));
}
