import { Pool } from 'pg';
import { createDb, createPool, type Database } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';

export const TEST_POOL_MAX = 20;

export function getTestDatabaseUrl(): string {
  return (
    process.env['TEST_DATABASE_URL'] ??
    'postgres://ticketcraft:ticketcraft@localhost:5433/ticketcraft_test'
  );
}

export function createTestDb(): { pool: Pool; db: Database } {
  const pool = createPool(getTestDatabaseUrl(), TEST_POOL_MAX);
  return { pool, db: createDb(pool) };
}

export async function migrateTestDb(db: Database): Promise<void> {
  await runMigrations(db);
}

export async function truncateAll(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__drizzle_migrations'`,
  );
  if (rows.length === 0) {
    return;
  }
  const tables = rows
    .map((row) => {
      if (!/^[a-z_][a-z0-9_]*$/.test(row.tablename)) {
        throw new Error(`Unexpected table name: ${row.tablename}`);
      }
      return `"${row.tablename}"`;
    })
    .join(', ');
  await pool.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}
