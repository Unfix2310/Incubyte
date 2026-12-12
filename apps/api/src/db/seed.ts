import type { Database } from './client.js';

export interface SeedOptions {
  nodeEnv: string;
  adminEmail?: string;
  adminPassword?: string;
  demoUserEmail?: string;
  demoUserPassword?: string;
  now?: Date;
}

export interface SeedResult {
  adminEmail: string;
  demoUserEmail: string;
  eventsSeeded: number;
}

export async function seedDatabase(_db: Database, _options: SeedOptions): Promise<SeedResult> {
  throw new Error('not implemented');
}
