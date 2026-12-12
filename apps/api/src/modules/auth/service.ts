import type { RegisterInput } from '@ticketcraft/shared';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  createdAt: string;
}

export interface AuthResult {
  user: PublicUser;
  token: string;
}

export interface AuthServiceDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
}

export async function registerUser(
  _deps: AuthServiceDeps,
  _input: RegisterInput,
): Promise<AuthResult> {
  throw new Error('not implemented');
}
