import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

export function createPool(connectionString: string, max = 20): Pool {
  return new Pool({ connectionString, max });
}

export function createDb(pool: Pool): Database {
  return drizzle(pool, { schema });
}
