export interface AppConfig {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  TEST_DATABASE_URL?: string | undefined;
  JWT_SECRET: string;
  SESSION_TTL_HOURS: number;
  APP_ORIGIN: string;
  TRUST_PROXY_HOPS: number;
  RESERVATION_TTL_SECONDS: number;
  MAX_TICKETS_PER_RESERVATION: number;
  MAX_LIVE_HOLDS_PER_USER: number;
  RESERVATION_CREATES_PER_10_MIN: number;
  FEW_LEFT_THRESHOLD: number;
  ADMIN_EMAIL?: string | undefined;
  ADMIN_PASSWORD?: string | undefined;
}

export function parseConfig(_env: NodeJS.ProcessEnv): AppConfig {
  throw new Error('not implemented');
}
