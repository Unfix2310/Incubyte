import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorMiddleware } from '../src/http/errors.js';
import {
  requireAdmin,
  requireAuth,
  type AuthenticatedRequest,
} from '../src/http/middleware/auth.js';

function makeAdminTestApp(role?: 'user' | 'admin') {
  const app = express();
  app.use((req, _res, next) => {
    if (role) {
      (req as AuthenticatedRequest).auth = {
        method: 'bearer',
        user: {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Test',
          email: 'test@example.com',
          role,
          createdAt: '2026-10-18T12:00:00.000Z',
        },
      };
    }
    next();
  });
  app.get('/admin-only', requireAuth, requireAdmin, (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.use(errorMiddleware);
  return app;
}

describe('requireAdmin middleware', () => {
  it('requireAdmin: 401 anonymous, 403 user, pass admin', async () => {
    const anon = await request(makeAdminTestApp()).get('/admin-only');
    expect(anon.status).toBe(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');

    const user = await request(makeAdminTestApp('user')).get('/admin-only');
    expect(user.status).toBe(403);
    expect(user.body.error.code).toBe('FORBIDDEN');

    const admin = await request(makeAdminTestApp('admin')).get('/admin-only');
    expect(admin.status).toBe(200);
    expect(admin.body).toEqual({ ok: true });
  });
});
