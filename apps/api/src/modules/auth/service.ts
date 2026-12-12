import { AppError, ERROR_CODES, type LoginInput, type RegisterInput } from '@ticketcraft/shared';
import { eq, sql } from 'drizzle-orm';
import type { Clock } from '../../clock.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { isPgUniqueViolation } from '../../db/errors.js';
import { users, type UserRow } from '../../db/schema.js';
import * as passwordUtil from './password.js';
import { signSessionToken } from './tokens.js';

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

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function registerUser(
  deps: AuthServiceDeps,
  input: RegisterInput,
): Promise<AuthResult> {
  const passwordHash = await passwordUtil.hashPassword(input.password);
  const now = deps.clock.now();

  try {
    const [created] = await deps.db
      .insert(users)
      .values({
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'user',
        createdAt: now,
      })
      .returning();

    if (!created) {
      throw new Error('Insert returned no user row');
    }

    const token = await signSessionToken(created.id, deps.config, now);
    return {
      user: toPublicUser(created),
      token,
    };
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new AppError(
        'EMAIL_TAKEN',
        ERROR_CODES.EMAIL_TAKEN,
        'An account with this email already exists.',
      );
    }
    throw err;
  }
}

export async function loginUser(deps: AuthServiceDeps, input: LoginInput): Promise<AuthResult> {
  const [user] = await deps.db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.email})`, input.email))
    .limit(1);

  // SPEC §8: always run scrypt verification even when the user does not exist (timing guard)
  const hashToVerify = user ? user.passwordHash : passwordUtil.DUMMY_PASSWORD_HASH;
  const ok = await passwordUtil.verifyPassword(input.password, hashToVerify);

  if (!user || !ok) {
    throw new AppError(
      'INVALID_CREDENTIALS',
      ERROR_CODES.INVALID_CREDENTIALS,
      'Invalid email or password.',
    );
  }

  const token = await signSessionToken(user.id, deps.config, deps.clock.now());
  return {
    user: toPublicUser(user),
    token,
  };
}
