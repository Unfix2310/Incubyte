import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export type Database = NodePgDatabase;

export function createPool(connectionString: string, max = 20): Pool {
  return new Pool({ connectionString, max });
}

export function createDb(pool: Pool): Database {
  return drizzle(pool);
}
