import type { AppConfig } from '../../config/env.js';

export function sessionCookieName(_nodeEnv: AppConfig['NODE_ENV']): string {
  throw new Error('not implemented');
}

export async function signSessionToken(
  _userId: string,
  _config: AppConfig,
  _now: Date,
): Promise<string> {
  throw new Error('not implemented');
}

export async function verifySessionToken(
  _token: string,
  _config: AppConfig,
  _now: Date,
): Promise<{ sub: string }> {
  throw new Error('not implemented');
}
