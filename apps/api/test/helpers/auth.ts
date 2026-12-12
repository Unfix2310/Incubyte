import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import request from 'supertest';
import type { Database } from '../../src/db/client.js';
import { users } from '../../src/db/schema.js';
import { CSRF_HEADERS } from './app.js';

export async function createTestUser(
  app: Express,
  db: Database,
  opts: { email?: string; name?: string; role?: 'user' | 'admin' } = {},
) {
  const email = opts.email ?? (opts.role === 'admin' ? 'admin@example.com' : 'user@example.com');
  const name = opts.name ?? (opts.role === 'admin' ? 'Admin User' : 'Regular User');
  const res = await request(app).post('/api/auth/register').set(CSRF_HEADERS).send({
    name,
    email,
    password: 'Password123!',
  });
  if (res.status !== 201) {
    throw new Error(`Failed to register test user: ${res.status} ${JSON.stringify(res.body)}`);
  }

  if (opts.role === 'admin') {
    await db
      .update(users)
      .set({ role: 'admin' })
      .where(eq(users.id, res.body.user.id as string));
  }

  return {
    user: { ...res.body.user, role: opts.role ?? 'user' } as {
      id: string;
      name: string;
      email: string;
      role: 'user' | 'admin';
    },
    token: res.body.token as string,
    cookie: res.headers['set-cookie']?.[0] ?? '',
  };
}
