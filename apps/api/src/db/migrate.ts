import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadOptionalEnvFiles, resolveDbEnvCandidates } from '../config/env.js';
import { createDb, createPool, type Database } from './client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const localMigrations = path.resolve(here, 'migrations');
const MIGRATIONS_DIR = fs.existsSync(localMigrations)
  ? localMigrations
  : path.resolve(here, '../../src/db/migrations');

export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  loadOptionalEnvFiles(resolveDbEnvCandidates(here));
  const url = process.env['DATABASE_URL'];
  if (!url) {
    process.stderr.write('DATABASE_URL is required\n');
    process.exit(1);
  }
  const pool = createPool(url, 1);
  try {
    await runMigrations(createDb(pool));
  } finally {
    await pool.end();
  }
}
