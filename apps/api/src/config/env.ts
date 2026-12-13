import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).default(24),
  APP_ORIGIN: z.string().url('APP_ORIGIN must be a valid URL'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  RESERVATION_TTL_SECONDS: z.coerce.number().int().min(1).default(480),
  MAX_TICKETS_PER_RESERVATION: z.coerce.number().int().min(1).default(10),
  MAX_LIVE_HOLDS_PER_USER: z.coerce.number().int().min(1).default(3),
  RESERVATION_CREATES_PER_10_MIN: z.coerce.number().int().min(1).default(10),
  FEW_LEFT_THRESHOLD: z.coerce.number().int().min(1).default(20),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(1).optional(),
});

export type AppConfig = z.infer<typeof envSchema>;

export function parseConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export function resolveDbEnvCandidates(moduleDir: string, cwd: string = process.cwd()): string[] {
  const candidates = [path.resolve(cwd, '.env'), path.resolve(moduleDir, '../../../../.env')];
  return [...new Set(candidates)];
}

export function loadOptionalEnvFiles(candidates: string[]): void {
  for (const envPath of candidates) {
    try {
      process.loadEnvFile?.(envPath);
    } catch {
      // .env is optional when variables come from the environment
    }
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return parseConfig(env);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
